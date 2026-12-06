import { describe, expect, it } from "vitest";

import { costParts } from "./cost";
import { parseFindings } from "./findings";
import { reviewGoal } from "./goal";

const figures = (line: string) => costParts(line).filter((part) => part.figure).map((part) => part.text);

describe("costParts", () => {
  it("finds the figure in a cost sentence", () => {
    expect(figures("About 5% of checkouts fail at this step.")).toEqual(["5%"]);
    expect(figures("The nightly job spends $1,300 a month on transfer that buys nothing.")).toEqual(["$1,300"]);
    expect(figures("About 1 in 20 imports is stored twice.")).toEqual(["1 in 20"]);
    expect(figures("Every dashboard visit waits 4 seconds for queries it does not need.")).toEqual(["4 seconds"]);
    expect(figures("One burst of requests lets a customer withdraw 10 times what their wallet holds.")).toEqual(["10 times"]);
  });

  it("gives the sentence back whole", () => {
    const line = "Any signed-in customer can read all 12,400 invoices.";
    expect(costParts(line).map((part) => part.text).join("")).toBe(line);
    expect(costParts("Nothing to count here.")).toEqual([{ text: "Nothing to count here.", figure: false }]);
  });
});

const FINDING = {
  id: "F-01", severity: "medium", category: "efficiency", title: "One query per invoice", file: "src/a.ts", line: 3, summary: "A query in a loop.",
  excerpt: { start: 1, lines: ["a", "b", "c"] }, proof: { command: "pnpm test", output: "FAIL", patch: "+test" },
};
const review = (finding: unknown) => JSON.stringify({ version: 1, repository: "https://github.com/a/b", commit: "a".repeat(40), findings: [finding] });

describe("a finding's cost", () => {
  it("is read with its kind and basis", () => {
    const parsed = parseFindings(review({ ...FINDING, cost: { kind: "time", line: "  Every visit waits 4 seconds.  ", basis: "Measured in the proof." } }));
    expect(parsed.ok && parsed.review.findings[0]!.cost).toEqual({ kind: "time", line: "Every visit waits 4 seconds.", basis: "Measured in the proof." });
    expect(parsed.ok && parsed.review.findings[0]!.category).toBe("efficiency");
  });

  it("is not required: a review made before it was asked for still opens", () => {
    const parsed = parseFindings(review(FINDING));
    expect(parsed.ok && parsed.review.findings[0]!.cost).toBeNull();
  });

  it("is asked of the swarm, and checked by the judge", () => {
    const goal = reviewGoal({ repo: { owner: "a", name: "b", ref: null } });
    expect(goal).toContain("- [ ] every finding has a `cost`");
    expect(goal).toContain("quiet waste");
    expect(goal.split("\n")[0]).toBe("# Code review: a/b");
  });
});
