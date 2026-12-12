/**
 * Runs every finding's proof again, outside the swarm, and writes what happened (`verified.json`).
 * Node 22.18 or newer runs it as it is; it needs Docker.
 *
 *   node scripts/verify.ts --findings deliverables/findings.json --setup deliverables/setup.sh \
 *     [--repo <local folder or git URL>] [--image sharednet-goal-agents:1] [--timeout 300] [--out verified.json]
 *
 * In one fresh container: the repository at the reviewed commit (cloned from `--repo`, or from the
 * URL in findings.json), then `setup.sh` from its root with the network on, then the network cut and,
 * for each finding, its test patch applied to a clean tree and its command run. See src/review/verify.ts
 * for what each verdict means. Exits 0 when the verification ran, whatever it found.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { parseFindings } from "../src/review/findings.ts";
import {
  countVerdicts,
  isTestPath,
  patchFiles,
  patchText,
  tail,
  verdictOf,
  type ProofRun,
  type Verification,
  VERIFIED_FILE,
} from "../src/review/verify.ts";

const { values } = parseArgs({
  options: {
    findings: { type: "string" },
    setup: { type: "string" },
    repo: { type: "string" },
    image: { type: "string", default: "sharednet-goal-agents:1" },
    timeout: { type: "string", default: "300" },
    "setup-timeout": { type: "string", default: "1800" },
    out: { type: "string" },
    keep: { type: "boolean", default: false },
  },
});
function stop(message: string): never {
  console.error(message);
  process.exit(2);
}
if (!values.findings || !values.setup) stop("usage: node scripts/verify.ts --findings findings.json --setup setup.sh [--repo <folder or URL>] [--out verified.json]");
const parsed = parseFindings(readFileSync(values.findings, "utf8"));
if (!parsed.ok) stop(`${values.findings}: ${parsed.error}`);
const delivery = parsed.review;
const commit = delivery.commit;
if (!/^[0-9a-f]{40}$/.test(commit)) stop(`findings.json names no full commit SHA (${commit}).`);
const source = values.repo ?? delivery.repository;
const proofSecs = Number(values.timeout);
const setupSecs = Number(values["setup-timeout"]);
const out = resolve(values.out ?? VERIFIED_FILE);

type Ran = { status: number | null; out: string; secs: number; timedOut: boolean };
function run(args: string[], options: { input?: string; secs?: number } = {}): Ran {
  const started = Date.now();
  const result = spawnSync(args[0]!, args.slice(1), {
    input: options.input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: options.secs ? (options.secs + 30) * 1000 : undefined,
  });
  return {
    status: result.status,
    out: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    secs: Math.round((Date.now() - started) / 100) / 10,
    timedOut: result.error?.message.includes("ETIMEDOUT") ?? false,
  };
}
/** A command in the container, from the repository's root. `timeout` inside the container ends it, so a hang is a timeout and not a stuck verifier. */
const inside = (name: string, script: string, secs: number, input?: string): Ran => {
  const ran = run(["docker", "exec", "-i", "-w", "/work/repo", name, "bash", "-c", `timeout -k 10 ${secs} bash -c ${quote(script)}`], { input, secs });
  return { ...ran, timedOut: ran.timedOut || ran.status === 124 || ran.status === 137 };
};
const quote = (text: string): string => `'${text.replace(/'/g, `'\\''`)}'`;

const name = `dbs-verify-${process.pid}-${Date.now().toString(36)}`;
const started = new Date().toISOString();
let scratch: string | null = null;
try {
  const up = run(["docker", "run", "-d", "--init", "--name", name, "--label", "deep-bug-swarm=verify", "--entrypoint", "sleep", values.image!, "infinity"]);
  if (up.status !== 0) stop(`docker could not start ${values.image}: ${tail(up.out, 400)}`);

  // /work belongs to the image's own user (the agent image runs as `node`, not root), as everything
  // copied into it must, or git and the setup could not write there.
  const owner = `${run(["docker", "exec", name, "id", "-u"]).out.trim()}:${run(["docker", "exec", name, "id", "-g"]).out.trim()}`;
  const own = (path: string): Ran => run(["docker", "exec", "-u", "0", name, "chown", "-R", owner, path]);
  run(["docker", "exec", "-u", "0", name, "mkdir", "-p", "/work"]);
  own("/work");

  // The repository, at the reviewed commit, in /work/repo. A local folder is cloned here first, so a
  // commit that was never pushed can be verified and nothing but its history goes in (not the
  // node_modules a review left behind); a URL is cloned inside the container.
  const local = existsSync(source) && statSync(source).isDirectory();
  if (local) {
    scratch = mkdtempSync(join(tmpdir(), "dbs-verify-"));
    const history = run(["git", "clone", "-q", "--no-checkout", "--no-hardlinks", resolve(source), join(scratch, "repo")], { secs: 900 });
    if (history.status !== 0) stop(`${source} is not a git repository that can be cloned: ${tail(history.out, 400)}`);
    const copied = run(["docker", "cp", join(scratch, "repo"), `${name}:/work/repo`]);
    if (copied.status !== 0) stop(`could not copy ${source} into the container: ${tail(copied.out, 400)}`);
    own("/work/repo");
  } else {
    const cloned = run(["docker", "exec", name, "git", "clone", "-q", "--no-checkout", source, "/work/repo"], { secs: 900 });
    if (cloned.status !== 0) stop(`could not clone ${source}: ${tail(cloned.out, 400)}`);
  }
  const at = inside(name, `git -c safe.directory='*' checkout -q --detach ${commit} && git -c safe.directory='*' clean -fdqx`, 300);
  if (at.status !== 0) stop(`the repository has no commit ${commit}: ${tail(at.out, 400)}`);

  // The setup, as the swarm wrote it, with the network on. Then whatever it left that git tracks is the
  // base every proof starts from; what it installed (ignored folders: node_modules, .venv, target) stays.
  const setupCopy = run(["docker", "cp", resolve(values.setup), `${name}:/work/setup.sh`]);
  if (setupCopy.status !== 0) stop(`could not copy ${values.setup}: ${tail(setupCopy.out, 400)}`);
  own("/work/setup.sh");
  const setupRun = inside(name, "bash /work/setup.sh", setupSecs);
  const setupOk = setupRun.status === 0 && !setupRun.timedOut;
  inside(name, "git -c safe.directory='*' add -A && git -c safe.directory='*' -c user.name=verify -c user.email=verify@deep-bug-swarm -c commit.gpgsign=false commit -qm 'after setup' --allow-empty --no-verify", 300);
  const base = inside(name, "git -c safe.directory='*' rev-parse HEAD", 60).out.trim();

  // Proofs run offline: a proof is a test of the code, and a review sends nothing to anyone's server.
  const networks = run(["docker", "inspect", "-f", "{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}", name]).out.trim().split(/\s+/).filter(Boolean);
  let offline = true;
  for (const network of networks) offline = run(["docker", "network", "disconnect", "-f", network, name]).status === 0 && offline;

  const runs: ProofRun[] = [];
  for (const finding of delivery.findings) {
    const patch = patchText(finding.proof.patch);
    const changed = patchFiles(patch);
    const record = (fields: Omit<ProofRun, "id" | "changed" | "test_only">): void => {
      runs.push({ id: finding.id, changed, test_only: changed.length > 0 && changed.every(isTestPath), ...fields });
      console.log(`${finding.id}  ${fields.verdict.padEnd(15)} ${String(fields.secs).padStart(6)}s  ${finding.title.slice(0, 70)}`);
    };
    if (!setupOk) {
      record({ verdict: "unverifiable", exit: null, secs: 0, output: "the setup did not run (see setup.output)" });
      continue;
    }
    inside(name, `git -c safe.directory='*' reset -q --hard ${base} && git -c safe.directory='*' clean -fdq`, 300);
    const apply = inside(name, "git -c safe.directory='*' apply --recount --whitespace=nowarn -", 120, patch);
    if (apply.status !== 0) {
      record({ verdict: verdictOf({ setupOk, applied: false, timedOut: false, exit: null }), exit: null, secs: apply.secs, output: tail(apply.out) });
      continue;
    }
    const proof = inside(name, finding.proof.command, proofSecs);
    record({
      verdict: verdictOf({ setupOk, applied: true, timedOut: proof.timedOut, exit: proof.status }),
      exit: proof.timedOut ? null : proof.status,
      secs: proof.secs,
      output: tail(proof.out),
    });
  }

  const verification: Verification = {
    version: 1,
    repository: delivery.repository,
    commit,
    image: values.image!,
    setup: { ok: setupOk, exit: setupRun.status, secs: setupRun.secs, output: tail(setupRun.out) },
    offline,
    runs,
    counts: countVerdicts(runs),
    started,
    ended: new Date().toISOString(),
  };
  writeFileSync(out, `${JSON.stringify(verification, null, 2)}\n`);
  const c = verification.counts;
  console.log(
    `\n${setupOk ? "setup ran" : "SETUP FAILED: nothing could be verified"}; ${c.reproduced} reproduced, ${c.not_reproduced} not reproduced, ` +
      `${c.patch_failed} patch failed, ${c.timeout} timed out, ${c.not_runnable} could not start, ${c.unverifiable} unverifiable` +
      `${offline ? "" : " (the network could not be cut)"}. Wrote ${out}`,
  );
  const touching = runs.filter((run) => run.verdict === "reproduced" && !run.test_only);
  if (touching.length) console.log(
    `${touching.length} reproduced proof(s) also change files that are not tests; read them: ${touching.map((run) => run.id).join(", ")}`,
  );
} finally {
  if (!values.keep) run(["docker", "rm", "-f", name]);
  if (scratch) rmSync(scratch, { recursive: true, force: true });
}
