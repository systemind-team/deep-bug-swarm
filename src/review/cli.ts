// With their extensions, so Node can run scripts/review.ts as it is.
import type { ReviewFindings } from "./findings.ts";
import { LOCAL_OWNER } from "./goal.ts";
import { parseRepo, type ReviewRepo } from "./repo.ts";
import type { Tier } from "./tiers.ts";
import type { Verdict, Verification } from "./verify.ts";

/**
 * The pure parts of `scripts/review.ts`, the one command that runs a review: of a GitHub repository
 * or a folder on this machine, at a size (medium, high, pro), in SharedNet's cloud or on this machine,
 * and that leaves everything it produced in one folder.
 */

/** What to review: a repository on GitHub, or a folder on this machine (a git repository). */
export type Source = { kind: "github"; repo: ReviewRepo } | { kind: "folder"; path: string };
/** Where the agents run: on SharedNet (`cloud`), or in Docker on this machine (`local`). */
export const WHERE = ["cloud", "local"] as const;
export type Where = (typeof WHERE)[number];
/**
 * Whose agents, in the cloud: the person's own Codex or Claude Code plan connected in SharedNet
 * (`own`, on their own tokens), or SharedNet's (`hosted`, paid with credits). On this machine the
 * agents are always the person's own.
 */
export const AGENTS = ["own", "hosted"] as const;
export type Agents = (typeof AGENTS)[number];

/** A folder when one is there by that name; otherwise a GitHub repository, named as `parseRepo` takes it. */
export function sourceOf(input: string, isFolder: (path: string) => boolean): Source | null {
  if (isFolder(input)) return { kind: "folder", path: input };
  const repo = parseRepo(input);
  return repo ? { kind: "github", repo } : null;
}

/**
 * Lines of tracked text, from the bytes GitHub counts per language (`/languages`): code averages
 * about 35 bytes a line. Only to pick a size, so a rough figure is enough.
 */
export const linesFromBytes = (bytes: number): number => Math.round(bytes / 35);

/**
 * The repository a folder is reviewed as: its GitHub origin when it has one (so the review can be
 * read on SharedNet, and a fix sent), otherwise `local/<folder name>`; at the folder's commit.
 */
export function folderRepo(input: { origin: string | null; name: string; commit: string }): ReviewRepo {
  const origin = input.origin ? parseRepo(input.origin.replace(/^git@github\.com:/i, "github.com/")) : null;
  const name = input.name.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^[.-]+/, "").slice(0, 100) || "repository";
  return origin ? { ...origin, ref: input.commit } : { owner: LOCAL_OWNER, name, ref: input.commit };
}

/** The body of `POST /plan`: SharedNet plans the team for the goal at this size, on the person's agents or its own. */
export const planBody = (goal: string, tier: Pick<Tier, "agents">, agents: Agents) => ({ goal, size: tier.agents, planner: "default", ...(agents === "hosted" ? { hosted: true } : {}) });

/** The seats of a review on this machine: the size's number of agents, all on one driver (and model). */
export function localAgents(tier: Pick<Tier, "agents">, driver: "codex" | "claude-code", model: string | null): string[] {
  return Array.from({ length: tier.agents }, () => (model ? `${driver}:${model}` : driver));
}

const VERDICT_WORDS: Record<Verdict, string> = {
  reproduced: "reproduced",
  not_reproduced: "did not fail",
  patch_failed: "patch did not apply",
  timeout: "timed out",
  not_runnable: "could not start",
  unverifiable: "not run (setup failed)",
};

/**
 * `REVIEW.md`, the one page the folder opens with: what was reviewed and how, every finding with
 * whether its proof failed again outside the swarm, and where each file is.
 */
export function reviewSummary(input: {
  review: ReviewFindings;
  verification: Verification | null;
  tier: Pick<Tier, "name" | "agents">;
  /** Null for a delivery made before and only checked here (`--from`). */
  where: Where | null;
  link: string | null;
}): string {
  const { review, verification } = input;
  const runs = new Map(verification?.runs.map((run) => [run.id, run]) ?? []);
  const counts = verification?.counts;
  const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\s+/g, " ");
  return [
    `# Review of ${review.repository || "a repository"}`,
    "",
    `Commit \`${review.commit}\`. ${input.where === null ? "A delivery made earlier, checked here." : `${input.tier.name} (${input.tier.agents} agents), ${input.where === "cloud" ? "on SharedNet" : "on this machine"}.`}${input.link ? ` The run: ${input.link}` : ""}`,
    "",
    `${review.findings.length} proved ${review.findings.length === 1 ? "bug" : "bugs"}` +
      (review.suspected !== null ? ` out of ${review.suspected} suspects` : "") +
      (review.dismissed !== null ? `, ${review.dismissed} dismissed` : "") +
      ".",
    verification
      ? verification.setup.ok
        ? `Every proof was run again outside the swarm (fresh container, \`setup.sh\`, network cut): ${counts!.reproduced} of ${verification.runs.length} failed as reported.`
        : "The proofs could not be run again: `deliverables/setup.sh` failed (see `verified.json`)."
      : "The proofs were not run again outside the swarm (no Docker, no `setup.sh`, or `--no-verify`).",
    "",
    "| | Severity | Finding | Where | Proof run again |",
    "| --- | --- | --- | --- | --- |",
    ...review.findings.map((finding) => {
      const run = runs.get(finding.id);
      const again = run ? VERDICT_WORDS[run.verdict] + (run.verdict === "reproduced" && !run.test_only ? " (patch changes code: read it)" : "") : "–";
      return `| ${finding.id} | ${finding.severity} | ${cell(finding.title)} | \`${cell(finding.file)}:${finding.line}\` | ${again} |`;
    }),
    "",
    "## Files",
    "",
    "- `deliverables/findings.json`: every finding, with its proof (patch, command, output), impact and cost",
    "- `deliverables/report.md`: what was read, and why each finding matters",
    "- `deliverables/setup.sh`: the commands that install what the tests need",
    ...(verification ? ["- `verified.json`: each proof run again, with its output"] : []),
    "",
  ].join("\n");
}
