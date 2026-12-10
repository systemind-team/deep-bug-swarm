/**
 * Writes the folder for a review on your own machine, and prints the command that runs it.
 * Node 22.18 or newer runs it as it is. See docs/local.md.
 *
 *   node scripts/local-review.ts github.com/owner/name [--agent codex:<model>]… [--focus security,…] [--out <folder>]
 *
 * The folder holds TASK.md (the goal the site sends, and who does what in this team) and `.review/`
 * (the check `goal run` runs when a seat says DONE). With no --agent, the team is two Codex seats.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import { FOCUS, type Focus } from "../src/review/goal.ts";
import { CHECK_FOLDER, CHECK_PARSER, CHECK_SCRIPT, localCommand, localSeats, localTask, type LocalSeat } from "../src/review/local.ts";
import { parseRepo } from "../src/review/repo.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { agent: { type: "string", multiple: true }, focus: { type: "string" }, out: { type: "string" } },
});
function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
/** A path as one word for the shell the person pastes the command into: as it is when that is safe, otherwise in single quotes. */
const shellWord = (text: string): string => (/^[\w@%+=:,./-]+$/.test(text) ? text : `'${text.replace(/'/g, `'\\''`)}'`);

const repo = positionals.length === 1 ? parseRepo(positionals[0]!) : null;
if (!repo) stop("Name one public GitHub repository: node scripts/local-review.ts github.com/owner/name");
const focus = values.focus?.split(",").map((item) => item.trim());
if (focus?.some((item) => !(FOCUS as readonly string[]).includes(item))) stop(`--focus takes ${FOCUS.join(", ")}.`);
let seats: LocalSeat[] = [];
try {
  seats = localSeats(values.agent ?? ["codex", "codex"]);
} catch (error) {
  stop((error as Error).message);
}

const folder = resolve(values.out ?? `review-${repo.owner}-${repo.name}`);
if (existsSync(folder) && (!statSync(folder).isDirectory() || readdirSync(folder).length)) stop(`${folder} is not an empty folder. A review starts in a folder of its own.`);
mkdirSync(resolve(folder, CHECK_FOLDER), { recursive: true });
writeFileSync(resolve(folder, "TASK.md"), localTask({ repo, focus: focus as Focus[] | undefined, seats }));
writeFileSync(resolve(folder, CHECK_FOLDER, "check.mjs"), CHECK_SCRIPT);
copyFileSync(new URL("../src/review/findings.ts", import.meta.url), resolve(folder, CHECK_FOLDER, CHECK_PARSER));

console.log(`Wrote ${folder}: TASK.md, ${CHECK_FOLDER}/check.mjs and ${CHECK_FOLDER}/${CHECK_PARSER}.

${seats.map((seat) => `  ${seat.name.padEnd(16)} ${seat.role === "red" ? "red team" : "builder"}`).join("\n")}

Run it from that folder (docs/local.md says where the Room is kept):

  cd ${shellWord(folder)}
  SID=$(sharednet session start --runtime custom --new --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["session_id"])')
  ${localCommand(seats).replace(/\n/g, "\n  ")}`);
