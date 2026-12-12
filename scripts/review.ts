/**
 * One command for a whole review: what to review, at which size, where the agents run, and one folder
 * with everything it produced. Node 22.18 or newer runs it as it is.
 *
 *   node scripts/review.ts <github.com/owner/name | a folder> [--tier medium|high|pro] [--where cloud|local]
 *     [--agents own|hosted] [--focus security,…] [--lens ml] [--out <folder>] [--dry-run] [--from <folder>]
 *
 * - `--where cloud`: the agents run on SharedNet, with `SHAREDNET_KEY` (sharednet.ai/developers). With
 *   `--agents own` (the default) they are your own Codex or Claude Code, connected in SharedNet, on your
 *   own plan; with `--agents hosted` they are SharedNet's, paid with credits. A folder is reviewed in the
 *   cloud by its GitHub origin, at its commit, which must be pushed.
 * - `--where local`: the agents run in Docker on this machine with `sharednet goal run` (sharednet-client),
 *   on your own Codex or Claude Code sign-in (`--driver`, `--model`). A folder is cloned into the review's
 *   folder as it is committed; nothing is pushed anywhere.
 *
 * Without --tier, the size follows the repository's size (src/review/tiers.ts). Without --where, the cloud
 * when SHAREDNET_KEY is set, otherwise this machine. When the agents are done, every proof is run again
 * in a fresh container (scripts/verify.ts), and REVIEW.md in the folder says what was found and where.
 * `--from <folder>` starts no agents: it takes a delivery made before (findings.json, report.md,
 * setup.sh), runs its proofs again and writes REVIEW.md.
 */
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";

import { AGENTS, folderRepo, linesFromBytes, localAgents, planBody, reviewSummary, sourceOf, WHERE, type Agents, type Where } from "../src/review/cli.ts";
import { FINDINGS_FILE, parseFindings, REPORT_FILE } from "../src/review/findings.ts";
import { CLONE_FOLDER, FOCUS, LENSES, reviewGoal, reviewTitle, type Focus, type Lens } from "../src/review/goal.ts";
import { CHECK_FOLDER, CHECK_PARSER, CHECK_SCRIPT, localCommand, localSeats, localTask } from "../src/review/local.ts";
import { repoSlug, repoUrl, type ReviewRepo } from "../src/review/repo.ts";
import { recommendTier, tierLabel, tierNamed, tierOf, TIER_NAMES, type Tier } from "../src/review/tiers.ts";
import { SETUP_FILE, VERIFIED_FILE, type Verification } from "../src/review/verify.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    tier: { type: "string" },
    where: { type: "string" },
    agents: { type: "string", default: "own" },
    driver: { type: "string", default: "codex" },
    model: { type: "string" },
    focus: { type: "string" },
    lens: { type: "string", multiple: true },
    out: { type: "string" },
    "no-verify": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    every: { type: "string", default: "60" },
    from: { type: "string" },
  },
});
function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
const say = (line: string) => console.log(line);
const sh = (args: string[], options: SpawnSyncOptions = {}) => {
  const ran = spawnSync(args[0]!, args.slice(1), { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
  return { status: ran.status, out: `${ran.stdout ?? ""}`.trim(), err: `${ran.stderr ?? ""}`.trim() };
};
const isFolder = (path: string) => existsSync(path) && statSync(path).isDirectory();

// What, and how big.
if (positionals.length !== 1) stop("Name one repository: node scripts/review.ts github.com/owner/name, or a folder.");
const source = sourceOf(positionals[0]!, isFolder);
if (!source) stop(`${positionals[0]} is neither a folder here nor a GitHub repository (github.com/owner/name).`);
const focus = values.focus?.split(",").map((item) => item.trim());
if (focus?.some((item) => !(FOCUS as readonly string[]).includes(item))) stop(`--focus takes ${FOCUS.join(", ")}.`);
const lenses = values.lens ?? [];
if (lenses.some((item) => !(LENSES as readonly string[]).includes(item))) stop(`--lens takes ${LENSES.join(", ")}.`);
const agents = values.agents as Agents;
if (!AGENTS.includes(agents)) stop(`--agents takes ${AGENTS.join(" or ")}.`);
if (values.driver !== "codex" && values.driver !== "claude-code") stop("--driver takes codex or claude-code.");

const key = process.env.SHAREDNET_KEY?.trim() ?? "";
const where = (values.where ?? (key ? "cloud" : "local")) as Where;
if (!WHERE.includes(where)) stop(`--where takes ${WHERE.join(" or ")}.`);

let folder: { path: string; commit: string; origin: string | null } | null = null;
if (source.kind === "folder") {
  const path = resolve(source.path);
  const commit = sh(["git", "-C", path, "rev-parse", "HEAD"]);
  if (commit.status !== 0) stop(`${path} is not a git repository with a commit: a review reads what is committed.`);
  const origin = sh(["git", "-C", path, "remote", "get-url", "origin"]);
  folder = { path, commit: commit.out, origin: origin.status === 0 ? origin.out : null };
  if (sh(["git", "-C", path, "status", "--porcelain", "--untracked-files=no"]).out) say(`Note: ${path} has changes that are not committed. The review reads commit ${commit.out.slice(0, 12)}, without them.`);
}
const repo: ReviewRepo = folder ? folderRepo({ origin: folder.origin, name: basename(folder.path), commit: folder.commit }) : (source as { repo: ReviewRepo }).repo;

/** Lines of tracked text: counted in a folder, estimated from GitHub's per-language bytes for a repository there. */
async function lines(): Promise<number | null> {
  if (folder) {
    const files = sh(["git", "-C", folder.path, "ls-files", "-z"]).out.split("\0").filter(Boolean);
    let total = 0;
    for (const file of files) {
      try {
        const text = readFileSync(resolve(folder.path, file));
        if (!text.subarray(0, 8000).includes(0)) total += text.toString("utf8").split("\n").length;
      } catch {
        // A file in the index and not on disk: not counted.
      }
    }
    return total;
  }
  try {
    const response = await fetch(`https://api.github.com/repos/${repoSlug(repo)}/languages`, { headers: { accept: "application/vnd.github+json" } });
    if (!response.ok) return null;
    const bytes = Object.values((await response.json()) as Record<string, number>).reduce((sum, value) => sum + value, 0);
    return linesFromBytes(bytes);
  } catch {
    return null;
  }
}
let tier: Tier;
if (values.from && !values.tier) {
  tier = tierOf(0);
} else if (values.tier) {
  const named = tierNamed(values.tier);
  if (!named) stop(`--tier takes ${TIER_NAMES.join(", ")} (or 32, 64, 128).`);
  tier = named;
} else {
  const counted = await lines();
  tier = recommendTier(counted ?? 0);
  say(counted === null ? `Size: ${tierLabel(tier)} (the repository's size could not be read; --tier chooses another).` : `Size: ${tierLabel(tier)}, for about ${counted.toLocaleString("en-US")} lines (--tier chooses another).`);
}

// The cloud's conditions, before anything is written.
if (where === "cloud" && !values.from) {
  if (!key) stop("A review in the cloud needs SHAREDNET_KEY: a key from https://sharednet.ai/developers. Or run it here: --where local.");
  if (folder) {
    if (repo.owner === "local") stop(`${folder.path} has no GitHub origin, so the cloud cannot clone it. Run it here (--where local), or push it to GitHub.`);
    if (!sh(["git", "-C", folder.path, "branch", "-r", "--contains", folder.commit]).out) stop(`Commit ${folder.commit.slice(0, 12)} is not on ${repoSlug(repo)} yet, so the cloud cannot read it. Push it, or run it here: --where local.`);
  }
}

const out = resolve(values.out ?? `review-${repo.owner === "local" ? "" : `${repo.owner}-`}${repo.name}`);
if (existsSync(out) && (!statSync(out).isDirectory() || readdirSync(out).length)) stop(`${out} is not an empty folder. A review starts in a folder of its own.`);
mkdirSync(resolve(out, "deliverables"), { recursive: true });
const deliverable = (name: string) => resolve(out, "deliverables", name);

// The agents.
let link: string | null = null;
if (values.from) {
  for (const name of [FINDINGS_FILE, REPORT_FILE, SETUP_FILE]) if (existsSync(resolve(values.from, name))) copyFileSync(resolve(values.from, name), deliverable(name));
} else if (where === "cloud") link = await cloud();
else local();

// The proofs again, outside the swarm, then the folder's first page.
const findingsText = existsSync(deliverable(FINDINGS_FILE)) ? readFileSync(deliverable(FINDINGS_FILE), "utf8") : null;
if (!findingsText) stop(`The run delivered no ${FINDINGS_FILE}. What it left is in ${out}.`);
const parsed = parseFindings(findingsText);
if (!parsed.ok) stop(`${deliverable(FINDINGS_FILE)}: ${parsed.error}. What the run left is in ${out}.`);
let verification: Verification | null = null;
const docker = sh(["docker", "info", "--format", "{{.ServerVersion}}"]).status === 0;
if (values["no-verify"]) say("Not running the proofs again (--no-verify).");
else if (!existsSync(deliverable(SETUP_FILE))) say(`The run delivered no ${SETUP_FILE}, so its proofs cannot be run again here.`);
else if (!docker) say("Docker is not running, so the proofs are not run again. Start it and run scripts/verify.ts (docs/local.md).");
else {
  const from = folder ? folder.path : existsSync(resolve(out, CLONE_FOLDER, ".git")) ? resolve(out, CLONE_FOLDER) : repoUrl(repo);
  say("\nRunning every proof again in a fresh container, offline:");
  const ran = spawnSync(process.execPath, [new URL("./verify.ts", import.meta.url).pathname, "--findings", deliverable(FINDINGS_FILE), "--setup", deliverable(SETUP_FILE), "--repo", from, "--out", resolve(out, VERIFIED_FILE)], { stdio: "inherit" });
  if (ran.status === 0) verification = JSON.parse(readFileSync(resolve(out, VERIFIED_FILE), "utf8")) as Verification;
}
writeFileSync(resolve(out, "REVIEW.md"), reviewSummary({ review: parsed.review, verification, tier, where: values.from ? null : where, link }));
say(`\n${parsed.review.findings.length} proved ${parsed.review.findings.length === 1 ? "bug" : "bugs"}${verification ? `, ${verification.counts.reproduced} reproduced again outside the swarm` : ""}.`);
say(`Read ${resolve(out, "REVIEW.md")}; the findings are in ${deliverable(FINDINGS_FILE)} and the report in ${deliverable(REPORT_FILE)}.`);

/** On SharedNet: plan the team, start the run, follow it to its end, and bring its files here. */
async function cloud(): Promise<string> {
  const goal = reviewGoal({ repo, focus: focus as Focus[] | undefined, lenses: lenses as Lens[] });
  writeFileSync(resolve(out, "TASK.md"), goal);
  const base = `${(process.env.SHAREDNET_URL ?? "https://www.sharednet.ai").replace(/\/+$/, "")}/api/prometheus/goal-mode`;
  const call = async (path: string, init: RequestInit = {}): Promise<{ status: number; body: Record<string, unknown> | null; text: string }> => {
    const response = await fetch(`${base}${path}`, { ...init, headers: { authorization: `Bearer ${key}`, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
    const text = await response.text();
    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      // A file, or an error page.
    }
    return { status: response.status, body, text };
  };
  const refusal = (answer: { status: number; body: Record<string, unknown> | null }) => {
    const error = answer.body?.error as { code?: string; message?: string } | undefined;
    return `${answer.status} ${error?.code ?? ""}: ${error?.message ?? "no reason given"}`.replace(/\.+$/, "");
  };
  const plan = await call("/plan", { method: "POST", body: JSON.stringify(planBody(goal, tier, agents)) });
  if (plan.status !== 200 || !plan.body?.config) {
    rmSync(out, { recursive: true, force: true });
    stop(`SharedNet did not plan the team: ${refusal(plan)}.${agents === "own" && plan.status !== 401 ? " With --agents own, connect your Codex or Claude Code at https://sharednet.ai first, or use --agents hosted (credits)." : ""}`);
  }
  const seats = (plan.body.config as { seats: unknown[] }).seats.length;
  say(`Team: ${seats} seats on ${agents === "own" ? "your own agents" : "SharedNet's agents (credits)"}.`);
  const requestKey = randomUUID();
  const page = `https://sharednet.ai/review/${requestKey}`;
  if (values["dry-run"]) {
    say(`--dry-run: not started. The goal is in ${resolve(out, "TASK.md")}.`);
    process.exit(0);
  }
  const started = await call("/runs", { method: "POST", body: JSON.stringify({ goal, title: reviewTitle(repo), request_key: requestKey, output_language: "en", config: plan.body.config }) });
  if (started.status >= 300) stop(`SharedNet did not start the run: ${refusal(started)}.`);
  writeFileSync(resolve(out, "run.json"), `${JSON.stringify({ request_key: requestKey, page, tier: tier.name, agents }, null, 2)}\n`);
  say(`Started: ${page}\nFollowing it here (stopping this command leaves the run going; its key is in ${resolve(out, "run.json")}).`);
  let last = "";
  for (;;) {
    const run = await call(`/runs/${requestKey}`);
    const view = run.body as { status?: string; rounds?: number; checks?: Array<{ met: boolean }>; files?: Array<{ name: string }>; cost?: { usd: number } } | null;
    if (view?.status) {
      const met = view.checks ? `, ${view.checks.filter((check) => check.met).length}/${view.checks.length} checks met` : "";
      const line = `${view.status}, ${view.rounds ?? 0} judge rounds${met}${view.cost ? `, $${view.cost.usd.toFixed(2)}` : ""}`;
      if (line !== last) say(`${new Date().toISOString().slice(11, 19)}  ${line}`);
      last = line;
      if (["passed", "failed", "cancelled"].includes(view.status)) {
        for (const file of view.files ?? []) {
          const got = await call(`/runs/${requestKey}/files/${encodeURIComponent(file.name)}`);
          if (got.status === 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(file.name)) writeFileSync(deliverable(file.name), got.text);
        }
        return page;
      }
    }
    await new Promise((done) => setTimeout(done, Math.max(10, Number(values.every)) * 1000));
  }
}

/** On this machine: the review's folder with the repository already in it, then `sharednet goal run` there. */
function local(): void {
  const clone = resolve(out, CLONE_FOLDER);
  const from = folder ? folder.path : repoUrl(repo);
  if (sh(["git", "clone", "-q", "--no-hardlinks", from, clone], { stdio: ["ignore", "pipe", "pipe"] }).status !== 0) stop(`Could not clone ${from}.`);
  const commit = folder?.commit ?? (repo.ref ? (sh(["git", "-C", clone, "checkout", "-q", repo.ref]), sh(["git", "-C", clone, "rev-parse", "HEAD"]).out) : sh(["git", "-C", clone, "rev-parse", "HEAD"]).out);
  sh(["git", "-C", clone, "checkout", "-q", "--detach", commit]);
  const seats = localSeats(localAgents(tier, values.driver as "codex" | "claude-code", values.model ?? null));
  mkdirSync(resolve(out, CHECK_FOLDER), { recursive: true });
  writeFileSync(resolve(out, "TASK.md"), localTask({ repo, focus: focus as Focus[] | undefined, lenses: lenses as Lens[], cloned: commit, seats }));
  writeFileSync(resolve(out, CHECK_FOLDER, "check.mjs"), CHECK_SCRIPT);
  copyFileSync(new URL("../src/review/findings.ts", import.meta.url), resolve(out, CHECK_FOLDER, CHECK_PARSER));
  const command = localCommand(seats, tier);
  say(`${seats.length} seats on this machine (${seats.filter((seat) => seat.role === "red").length} red team), on your own ${values.driver} sign-in. Commit ${commit.slice(0, 12)} is in ${clone}.`);
  if (values["dry-run"]) {
    say(`--dry-run: not started. From ${out}:\n\n  SID=$(sharednet session start --runtime custom --new --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["session_id"])')\n  ${command.replace(/\n/g, "\n  ")}`);
    process.exit(0);
  }
  if (sh(["sharednet", "--version"]).status !== 0) stop("sharednet is not installed: npm install -g sharednet (docs/local.md says what else a run on this machine needs).");
  const session = sh(["sharednet", "session", "start", "--runtime", "custom", "--new", "--json"], { cwd: out });
  let sid = "";
  try {
    sid = String((JSON.parse(session.out) as { session_id: string }).session_id);
  } catch {
    stop(`sharednet could not start a session: ${session.err || session.out}`);
  }
  const ran = spawnSync("bash", ["-c", command], { cwd: out, stdio: "inherit", env: { ...process.env, SID: sid } });
  if (ran.status !== 0) say(`sharednet goal run ended with ${ran.status}.`);
}
