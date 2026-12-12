import { reviewGoal, type Focus, type Lens } from "./goal.ts";
import type { ReviewRepo } from "./repo.ts";
import { DEFAULT_TIER, tierOf } from "./tiers.ts";

/**
 * A review on the person's own machine (`docs/local.md`, `scripts/local-review.ts`). SharedNet's
 * `sharednet goal run` starts the agents in Docker containers here, on the person's own Codex or
 * Claude Code sign-in. The goal is the one the site sends; what SharedNet adds to it in a hosted
 * run (who builds and who proves, and a judge) is written here instead, as a few lines of brief
 * and a check that reads the delivery the way this site does.
 */
export type LocalSeat = { name: string; driver: "codex" | "claude-code"; model: string | null; role: "build" | "red" };

/** Where the check lives in the workspace: next to the agents, so a person can read what judges their run. */
export const CHECK_FOLDER = ".review";
export const CHECK_COMMAND = `node ${CHECK_FOLDER}/check.mjs`;
/** The findings parser, copied in beside the check so the check reads `findings.json` exactly as the site does. */
export const CHECK_PARSER = "findings.mts";

/**
 * The seats as `goal run` names them (`codex-1`, `claude-code-1`, numbered per driver in the order
 * of `--agent`), and each one's part. One seat in five is the red team, at least one, and the last
 * ones: a review needs a seat that proves what another raised.
 */
export function localSeats(agents: readonly string[]): LocalSeat[] {
  if (agents.length < 2) throw new Error("A review needs at least two agents: one raises suspects, another proves them.");
  const counts = new Map<string, number>();
  const red = Math.max(1, Math.floor(agents.length / 5));
  return agents.map((raw, index) => {
    const separator = raw.indexOf(":");
    const driver = (separator === -1 ? raw : raw.slice(0, separator)).trim();
    const model = separator === -1 ? null : raw.slice(separator + 1).trim() || null;
    if (driver !== "codex" && driver !== "claude-code") throw new Error(`--agent ${raw}: the driver is codex or claude-code.`);
    if (model !== null && !/^[A-Za-z0-9._/-][A-Za-z0-9._/:-]{0,99}$/.test(model)) throw new Error(`--agent ${raw}: that is not a model name.`);
    const number = (counts.get(driver) ?? 0) + 1;
    counts.set(driver, number);
    return { name: `${driver}-${number}`, driver, model, role: index >= agents.length - red ? "red" : "build" };
  });
}

const named = (seats: readonly LocalSeat[]): string => seats.map((seat) => `\`${seat.name}\``).join(", ");

/** The goal file: the review's goal as the site writes it, and who does what in this team. */
export function localTask(input: { repo: ReviewRepo; focus?: readonly Focus[]; lenses?: readonly Lens[]; cloned?: string; seats: readonly LocalSeat[] }): string {
  const builders = input.seats.filter((seat) => seat.role === "build");
  const red = input.seats.filter((seat) => seat.role === "red");
  return [
    reviewGoal({ repo: input.repo, focus: input.focus, lenses: input.lenses, cloned: input.cloned }).trimEnd(),
    "",
    "## This team",
    "",
    `You are ${input.seats.length} agents in one SharedNet Room. You share this workspace and talk only through the Room.`,
    "",
    `- ${named(builders)}: ${builders.length > 1 ? "builders. Divide the codebase between you" : "the builder. Take the whole codebase"}, read it and raise suspects, as above.`,
    `- ${named(red)}: the red team. Build nothing: take each suspect and make it fail in a test, or dismiss it, as above. When every suspect is settled and both files are in \`deliverables/\`, post DONE as a message of its own.`,
    `- DONE runs \`${CHECK_COMMAND}\`, which reads \`deliverables/findings.json\`, \`deliverables/report.md\` and \`deliverables/setup.sh\` the way the Deep Bug Swarm page reads them. If it fails, \`runner\` says why in the Room: fix that, then post DONE again. Leave \`${CHECK_FOLDER}/\` as it is.`,
    "",
  ].join("\n");
}

/**
 * The `goal run` that starts the team, as words for a shell. The check runs when a seat says DONE and
 * not on a timer (`--check-every 1d`), as in a hosted run: a half-written delivery that happens to
 * parse must not end the review. The time and the tokens are a size's: the smallest one unless another is given.
 */
export function localCommand(seats: readonly LocalSeat[], until: { after: string; budget: string } = tierOf(DEFAULT_TIER)): string {
  const agents = seats.map((seat) => `--agent ${seat.driver}${seat.model ? `:${seat.model}` : ""}`);
  return [
    "sharednet goal run TASK.md --session \"$SID\"",
    ...agents,
    `--until 'check: ${CHECK_COMMAND}'`,
    "--until 'said: /^DONE$/'",
    `--until 'after: ${until.after}'`,
    `--until 'budget: ${until.budget} tokens'`,
    "--check-every 1d",
  ].join(" \\\n  ");
}

/** The check `goal run` runs in its own container, on the workspace, with that image's Node (22.18 or newer strips the parser's types). */
export const CHECK_SCRIPT = `// The check of a Deep Bug Swarm review run with sharednet goal run (docs/local.md in deep-bug-swarm).
// It exits 0 when deliverables/ holds what the review asks for, read the way the Deep Bug Swarm page reads it.
import { readFileSync } from "node:fs";
import { deliveryProblem } from "./${CHECK_PARSER}";

const read = (name) => {
  try {
    return readFileSync(new URL(\`../deliverables/\${name}\`, import.meta.url), "utf8");
  } catch {
    return null;
  }
};
const setup = read("setup.sh");
const problem = deliveryProblem(read("findings.json"), read("report.md")) ??
  (setup?.trim() ? null : "deliverables/setup.sh is not there: the commands that install what the tests need, from a fresh clone");
if (problem) {
  console.log(\`Not done yet: \${problem}.\`);
  process.exit(1);
}
console.log("deliverables/findings.json, report.md and setup.sh are in the shape the review asks for. Run every proof again, offline: node scripts/verify.ts in deep-bug-swarm.");
`;
