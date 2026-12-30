import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

import { deliveryProblem } from "./findings";
import { CHECK_COMMAND, localCommand, localSeats, localTask } from "./local";

const finding = {
  id: "F-01",
  severity: "high",
  category: "correctness",
  title: "A title",
  file: "src/a.ts",
  line: 3,
  summary: "What goes wrong.",
  impact: { usually: "Such bugs lose data.", here: "Here a user loses a draft." },
  cost: { kind: "data", line: "One draft in 20 is lost.", basis: "Counted in the proof run." },
  reach: { path: "The save command (src/cli.ts:12) calls save (src/a.ts:3)", who: "anyone saving a draft" },
  excerpt: { start: 2, lines: ["a", "b"] },
  proof: { command: "pnpm vitest run a.test.ts", output: "FAIL", patch: "diff --git a/a.test.ts b/a.test.ts" },
};
const delivery = (findings: unknown[]) => JSON.stringify({ version: 1, repository: "https://github.com/o/r", commit: "a".repeat(40), suspected: 2, dismissed: 1, findings });

describe("localSeats", () => {
  it("names seats as goal run does and makes one in five the red team, the last ones", () => {
    expect(localSeats(["codex", "codex:gpt-6-luna"]).map((seat) => [seat.name, seat.model, seat.role])).toEqual([["codex-1", null, "build"], ["codex-2", "gpt-6-luna", "red"]]);
    const mixed = localSeats(["codex", "claude-code", "codex", "claude-code", "codex", "codex", "codex", "codex", "codex", "codex"]);
    expect(mixed.map((seat) => seat.name).slice(0, 4)).toEqual(["codex-1", "claude-code-1", "codex-2", "claude-code-2"]);
    expect(mixed.filter((seat) => seat.role === "red").map((seat) => seat.name)).toEqual(["codex-7", "codex-8"]);
  });

  it("refuses a team that cannot prove what it raises, and a driver goal run does not have", () => {
    expect(() => localSeats(["codex"])).toThrow(/at least two/);
    expect(() => localSeats(["gemini", "codex"])).toThrow(/codex or claude-code/);
  });
});

describe("localTask", () => {
  it("is the site's goal, then who builds and who proves, and what DONE runs", () => {
    const task = localTask({ repo: { owner: "o", name: "r", ref: null }, seats: localSeats(["codex", "codex", "claude-code"]) });
    expect(task.startsWith("# Code review: o/r\n")).toBe(true);
    expect(task).toContain("- `codex-1`, `codex-2`: builders.");
    expect(task).toContain("- `claude-code-1`: the red team.");
    expect(task).toMatch(/When every suspect has been tried and is proved, dismissed or open, every proved bug is written up,/);
    expect(task).toContain(`DONE runs \`${CHECK_COMMAND}\``);
  });
});

describe("localCommand", () => {
  it("runs the check on DONE only, within the smallest size's time and tokens", () => {
    const command = localCommand(localSeats(["codex:gpt-6-luna", "codex:gpt-6-luna"]));
    expect(command).toContain("--agent codex:gpt-6-luna \\\n  --agent codex:gpt-6-luna");
    expect(command).toContain(`--until 'check: ${CHECK_COMMAND}'`);
    expect(command).toContain("--until 'after: 2h'");
    expect(command).toContain("--until 'budget: 50M tokens'");
    expect(command).toContain("--check-every 1d");
  });
});

describe("deliveryProblem", () => {
  it("passes a delivery the page can show in full, with no finding as well as with one", () => {
    expect(deliveryProblem(delivery([finding]), "# Report")).toBeNull();
    expect(deliveryProblem(delivery([]), "# Report")).toBeNull();
  });

  it("says what is missing", () => {
    expect(deliveryProblem(null, "# Report")).toMatch(/findings.json is not there/);
    expect(deliveryProblem("{", "# Report")).toMatch(/not valid JSON/);
    expect(deliveryProblem(delivery([{ ...finding, impact: undefined }]), "# Report")).toMatch(/^F-01: impact/);
    expect(deliveryProblem(delivery([{ ...finding, cost: { kind: "data", line: "One in 20." } }]), "# Report")).toMatch(/^F-01: cost/);
    expect(deliveryProblem(delivery([{ ...finding, reach: undefined }]), "# Report")).toMatch(/^F-01: reach/);
    expect(deliveryProblem(delivery([finding]), " \n")).toMatch(/report.md is not there/);
  });
});

// What the person runs, run as they run it: Node takes the script as it is, and the check it writes
// runs on its own, with nothing but the parser copied in beside it.
describe("scripts/local-review.ts", () => {
  const script = fileURLToPath(new URL("../../scripts/local-review.ts", import.meta.url));
  const node = (args: string[], cwd?: string) => spawnSync(process.execPath, args, { cwd, encoding: "utf8" });
  let dir = "";
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it.skipIf(!process.features.typescript)("writes a folder whose check fails until the delivery is there, then passes", () => {
    dir = mkdtempSync(join(tmpdir(), "local review "));
    const folder = join(dir, "review o-r");
    const wrote = node([script, "github.com/o/r", "--out", folder]);
    expect(wrote.status, wrote.stderr).toBe(0);
    expect(wrote.stdout).toContain(`cd '${folder}'`);
    expect(readFileSync(join(folder, "TASK.md"), "utf8")).toContain("- `codex-2`: the red team.");

    const missing = node([".review/check.mjs"], folder);
    expect(missing.status).toBe(1);
    expect(missing.stdout).toContain("findings.json is not there");

    mkdirSync(join(folder, "deliverables"));
    writeFileSync(join(folder, "deliverables", "findings.json"), delivery([finding]));
    writeFileSync(join(folder, "deliverables", "report.md"), "# Report");
    const passed = node([".review/check.mjs"], folder);
    expect(passed.status, passed.stdout + passed.stderr).toBe(0);
  });

  it.skipIf(!process.features.typescript)("refuses a folder that is not empty, or not a folder", () => {
    dir = mkdtempSync(join(tmpdir(), "local-review-"));
    writeFileSync(join(dir, "file"), "");
    for (const out of [dir, join(dir, "file")]) {
      const refused = node([script, "o/r", "--out", out]);
      expect(refused.status).toBe(1);
      expect(refused.stderr).toContain("is not an empty folder");
    }
  });
});
