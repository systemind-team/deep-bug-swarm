/**
 * Proved by the environment: every finding's proof is run again outside the swarm, in a fresh clone of
 * the reviewed commit, with only what the swarm wrote down to set it up (`deliverables/setup.sh`).
 * A finding counts as reproduced only when its test patch applies there and its command fails.
 *
 * Why outside the swarm: an agent that says its test "really ran and really failed" can be wrong about
 * it, and a judge reading the delivery cannot tell. And why the setup is checked first: when the
 * environment itself is broken (a dependency that did not install, a full disk), every test fails, and
 * a check that only looks for failures would confirm every finding. So a setup that fails makes every
 * finding `unverifiable`, never `reproduced`.
 *
 * This file holds the pure parts: what counts as a test file, how a run becomes a verdict, and the
 * shape of the result. `scripts/verify.ts` runs them in Docker.
 */
import type { Finding } from "./findings.ts";

export const SETUP_FILE = "setup.sh";
export const VERIFIED_FILE = "verified.json";

export type Verdict =
  /** The patch applied, the command failed within its time: the bug shows. */
  | "reproduced"
  /** The patch applied and the command passed: the test does not show the bug here. */
  | "not_reproduced"
  /** The patch did not apply to the reviewed commit. */
  | "patch_failed"
  /** The command ran out of time. A hang can be a bug, but it is not counted as one. */
  | "timeout"
  /** The command could not start (exit 126 or 127: not found, or not executable). A failure, but not the test's. */
  | "not_runnable"
  /** The setup did not run, so nothing about this finding can be told. */
  | "unverifiable";

export type ProofRun = {
  id: string;
  verdict: Verdict;
  /** Exit code of the proof command (null when it did not run or ran out of time). */
  exit: number | null;
  secs: number;
  /**
   * Files the proof patch changed, and whether all of them are tests by their path. A proof should add only
   * tests; one that also changes code may have made the failure it shows. Not a verdict, because some
   * languages keep tests in the source file (Rust's `mod tests`): a person reads those.
   */
  changed: string[];
  test_only: boolean;
  /** The end of what the command printed (or why it did not run), at most `OUTPUT_TAIL` characters. */
  output: string;
};

export type Verification = {
  version: 1;
  repository: string;
  commit: string;
  image: string;
  setup: { ok: boolean; exit: number | null; secs: number; output: string };
  /** Proofs ran with the container's network cut, after the setup. */
  offline: boolean;
  runs: ProofRun[];
  counts: Record<Verdict, number>;
  started: string;
  ended: string;
};

export const OUTPUT_TAIL = 4000;

/**
 * A test file by its path, the way most ecosystems name them: a `test`, `tests`, `__tests__`, `spec`,
 * `specs`, `testing` or `testdata` folder, or a name like `x_test.go`, `x.test.ts`, `x.spec.js`,
 * `test_x.py`, `x_spec.rb`, `XTest.java`, `XTests.cs`.
 */
export function isTestPath(path: string): boolean {
  const parts = path.split("/").filter(Boolean);
  const name = parts.at(-1) ?? "";
  if (parts.slice(0, -1).some((dir) => /^(tests?|__tests__|specs?|testing|testdata|fixtures|e2e)$/i.test(dir))) return true;
  return (
    /[._-](test|tests|spec|specs)\.[A-Za-z0-9]+$/i.test(name) ||
    /^test_.+\.[A-Za-z0-9]+$/i.test(name) ||
    /^[A-Z][A-Za-z0-9]*Tests?\.(java|kt|cs|scala|swift)$/.test(name)
  );
}

/** How a proof's run reads as a verdict. A failing command is a reproduced bug only after the patch applied. */
export function verdictOf(run: { setupOk: boolean; applied: boolean; timedOut: boolean; exit: number | null }): Verdict {
  if (!run.setupOk) return "unverifiable";
  if (!run.applied) return "patch_failed";
  if (run.timedOut) return "timeout";
  if (run.exit === 126 || run.exit === 127) return "not_runnable";
  return run.exit === 0 ? "not_reproduced" : "reproduced";
}

export function countVerdicts(runs: readonly Pick<ProofRun, "verdict">[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { reproduced: 0, not_reproduced: 0, patch_failed: 0, timeout: 0, not_runnable: 0, unverifiable: 0 };
  for (const run of runs) counts[run.verdict] += 1;
  return counts;
}

/** Terminal colour and cursor codes, which test runners print and a page or a file should not. */
const ESCAPES = /\u001b\[[0-?]*[ -/]*[@-~]|\u001b[@-Z\\-_]/g;

/** The last characters of a run's output, without terminal codes, so a verification stays small and readable however much a test prints. */
export function tail(text: string, size = OUTPUT_TAIL): string {
  const plain = text.replace(ESCAPES, "");
  return plain.length > size ? `…${plain.slice(-size)}` : plain;
}

/**
 * A patch as `git apply` takes it. The findings parser trims a delivery's text, which can cut the newline
 * a patch ends with; `git apply` refuses a patch whose last line has none.
 */
export const patchText = (patch: string): string => (patch.endsWith("\n") ? patch : `${patch}\n`);

/** Files a unified diff changes, by its `+++ b/…` lines (and `--- a/…` for a deleted file). */
export function patchFiles(patch: string): string[] {
  const files = new Set<string>();
  let from: string | null = null;
  for (const line of patch.split("\n")) {
    if (line.startsWith("--- ")) from = line.slice(4).trim().replace(/^a\//, "");
    else if (line.startsWith("+++ ")) {
      const to = line.slice(4).trim();
      const path = to === "/dev/null" ? from : to.replace(/^b\//, "");
      if (path && path !== "/dev/null") files.add(path);
      from = null;
    }
  }
  return [...files];
}

/** The findings that a verification reproduced, in their order, each with its run. */
export function reproduced(findings: readonly Finding[], verification: Pick<Verification, "runs">): Array<{ finding: Finding; run: ProofRun }> {
  const byId = new Map(verification.runs.map((run) => [run.id, run]));
  return findings.flatMap((finding) => {
    const run = byId.get(finding.id);
    return run?.verdict === "reproduced" ? [{ finding, run }] : [];
  });
}
