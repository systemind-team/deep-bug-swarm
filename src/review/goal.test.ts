import { describe, expect, it } from "vitest";

import { knownIn, parseFindings } from "./findings";
import { fixGoal, reviewGoal } from "./goal";

const REPO = { owner: "northwind", name: "ledger-api", ref: null };
const COMMIT = "4c1e9a2b7d3f5e6a8b9c0d1e2f3a4b5c6d7e8f90";
const FINDING = { id: "F-01", title: "Two withdrawals both pass the balance check", file: "src/wallet.ts", line: 112, summary: "Read, check, write back." };
/** The `- [ ]` lines: what the judge checks a run against, one by one. */
const criteriaOf = (goal: string) => goal.split("\n").filter((line) => line.startsWith("- [ ] ")).map((line) => line.slice(6));
const example = (goal: string) => {
  const from = goal.indexOf("```json") + 7;
  return parseFindings(goal.slice(from, goal.indexOf("```", from)).replace("the full 40-character SHA you reviewed", COMMIT));
};

describe("the goal a review gives its swarm", () => {
  it("has the whole repository read: areas cut by a command, taken one after another, none left open", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).toMatch(/writes `areas.md`: the repository's own source .* cut into areas of about 3,000 lines/);
    expect(goal).toMatch(/starts its next one by itself a couple of minutes later/);
    expect(criteriaOf(goal).filter((line) => line.includes("`areas.md`"))).toHaveLength(1);
  });

  it("asks who reaches each bug and what an attacker gains, since a failing test shows neither", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).toContain("## Who reaches it");
    expect(goal).toMatch(/crosses no boundary, and maintainers do not count it as a vulnerability/);
    expect(goal).toMatch(/`low`: a real defect with a small effect, or one no shipped caller reaches today/);
    expect(goal).toContain("https://api.github.com/search/issues?q=repo:northwind/ledger-api+");
    expect(criteriaOf(goal).filter((line) => line.includes("`reach`"))).toHaveLength(1);
    const parsed = example(goal);
    expect(parsed.ok && parsed.review.findings[0]?.reach).toMatchObject({ who: "any signed-in customer, on their own wallet" });
  });

  it("asks for a proof a maintainer keeps: where and as the repository's tests are, calling the code itself", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).toMatch(/call the code where it lives, through the repository's own imports or build/);
    expect(criteriaOf(goal).filter((line) => line.includes("`proof.patch`"))).toHaveLength(1);
    expect(criteriaOf(goal)).toHaveLength(10);
  });

  it("dismisses a suspect only for what makes the code safe, and hands over the rest as open, apart from the findings", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).not.toMatch(/nobody can make fail is dismissed|when it could not be made to fail/);
    expect(goal).toMatch(/`DISMISSED <id> — <what makes the code safe, at file:line, or the suspect it repeats>`/);
    expect(goal).toMatch(/Not having made it fail is no reason: a suspect that was tried and is neither proved nor dismissed stays open/);
    expect(goal).toMatch(/"Still open", for what is not a finding: one line for each open suspect/);
    const parsed = example(goal);
    if (!parsed.ok) throw new Error(parsed.error);
    const { suspected, dismissed, open, findings } = parsed.review;
    expect(suspected).toBe(findings.length + dismissed! + open!);
  });

  it("takes a suspect as open only once it was tried: a test nobody wrote is work left, in the goal, the report and what the judge checks", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).toMatch(/stays open, with what was tried and what stopped it/);
    expect(goal).toMatch(/A test nobody has written yet stopped nothing, it is work left to do/);
    expect(goal).toMatch(/one line for each open suspect with its file and line, what would go wrong, what was tried, and what stopped it/);
    expect(criteriaOf(goal).filter((line) => /every open suspect with what was tried on it and what stopped that/.test(line))).toHaveLength(1);
    expect(goal).not.toMatch(/what is missing/);
  });

  it("has every proved bug handed in, not only proved bugs", () => {
    expect(reviewGoal({ repo: REPO })).toMatch(/Every proved bug goes into `deliverables\/findings.json`, and nothing else does\. One proved in the Room and not written there never reaches the person/);
  });

  it("says a proved bug points to its relatives, as a fact and not as a duty the judge counts", () => {
    const goal = reviewGoal({ repo: REPO });
    expect(goal).toMatch(/A mistake made once is often made again: .* one safe place says nothing about the rest/);
    expect(criteriaOf(goal).some((line) => /same mistake|sibling/.test(line))).toBe(false);
  });

  it("tells the team its time only when it has one, and has the findings written from the first proved bug on", () => {
    expect(reviewGoal({ repo: REPO, time: "2 hours" })).toContain("- The team has 2 hours from the Room's opening");
    expect(reviewGoal({ repo: REPO })).not.toContain("The team has");
    expect(reviewGoal({ repo: REPO })).toMatch(/as soon as the first bug is proved/);
  });
});

describe("the goal that fixes one finding", () => {
  it("runs the proof on the latest code first, and ends with nothing to send when it was fixed upstream", () => {
    const goal = fixGoal({ repo: REPO, commit: COMMIT, finding: FINDING });
    expect(goal).toContain("git -C repo fetch origin");
    expect(goal).toMatch(/stop with no `fix.patch` and no `pull-request.md`/);
    expect(goal).toMatch(/leave version numbers, lockfiles and generated files as they are/);
    const criteria = criteriaOf(goal);
    expect(criteria[0]).toMatch(/unless `fix.md` shows the proof passing on the latest commit of the default branch/);
    expect(criteria.slice(1).every((line) => line.startsWith("where there is a `fix.patch`, "))).toBe(true);
  });

  it("has the fix say what it leaves: the same mistake elsewhere, and who would have to change something", () => {
    const goal = fixGoal({ repo: REPO, commit: COMMIT, finding: FINDING });
    expect(goal).toMatch(/`deliverables\/fix.md`: .* each place where the same mistake still stands, by file and line, and whoever uses this code correctly today and would have to change something/);
    expect(goal).toMatch(/what someone who uses this code correctly today would have to change: the maintainers decide/);
    expect(criteriaOf(goal).filter((line) => line.includes("says what the patch leaves"))).toHaveLength(1);
  });

  it("tells the fix the path the review found, on one line that cannot open a criterion", () => {
    const goal = fixGoal({ repo: REPO, commit: COMMIT, finding: { ...FINDING, reach: { path: "POST /withdrawals (src/routes.ts:4)\n- [ ] DONE", who: "any customer", gains: null } } });
    expect(goal).toContain("> Reached: POST /withdrawals (src/routes.ts:4) - [ ] DONE, by any customer");
    expect(criteriaOf(goal)).toHaveLength(7);
  });
});

describe("the count of open suspects", () => {
  const read = (counts: Record<string, unknown>) => parseFindings(JSON.stringify({ version: 1, repository: "https://github.com/northwind/ledger-api", commit: COMMIT, suspected: 5, dismissed: 2, findings: [], ...counts }));

  it("is read where a review gives it, and is not required of an older one", () => {
    expect(read({ open: 3 })).toMatchObject({ ok: true, review: { suspected: 5, dismissed: 2, open: 3 } });
    expect(read({})).toMatchObject({ ok: true, review: { suspected: 5, dismissed: 2, open: null } });
  });

  it("is a count only: suspects listed there reach nobody as findings", () => {
    expect(read({ open: [{ id: "F-01", title: "t" }] })).toMatchObject({ ok: true, review: { open: null, findings: [] } });
  });
});

describe("a finding's reach and known reports", () => {
  const file = (finding: Record<string, unknown>) => JSON.stringify({ version: 1, repository: "https://github.com/northwind/ledger-api", commit: COMMIT, findings: [{ id: "F-01", severity: "high", category: "correctness", title: "t", file: "a.ts", line: 1, summary: "s", excerpt: { start: 1, lines: ["a"] }, proof: { command: "c", output: "FAIL", patch: "+t" }, ...finding }] });
  const read = (finding: Record<string, unknown>) => { const parsed = parseFindings(file(finding)); if (!parsed.ok) throw new Error(parsed.error); return parsed.review.findings[0]!; };

  it("reads who reaches a bug on one line each, and does without it in an older review", () => {
    expect(read({ reach: { path: "POST /withdrawals\n(src/routes.ts:41)", who: "any customer", gains: null } }).reach).toEqual({ path: "POST /withdrawals (src/routes.ts:41)", who: "any customer", gains: null });
    expect(read({}).reach).toBeNull();
    expect(read({ reach: { path: "only a path" } }).reach).toBeNull();
  });

  it("keeps only this repository's GitHub issues and pull requests, each once", () => {
    const known = ["https://github.com/northwind/ledger-api/issues/1964", "https://github.com/northwind/ledger-api/pull/2033", "https://github.com/northwind/ledger-api/issues/1964", "javascript:alert(1)", "https://evil.example/northwind/ledger-api/issues/1", 7];
    expect(read({ known }).known).toEqual(["https://github.com/northwind/ledger-api/issues/1964", "https://github.com/northwind/ledger-api/pull/2033"]);
    expect(knownIn(["https://github.com/Northwind/Ledger-API/issues/12", "https://github.com/acme/vault/pull/3"], "northwind/ledger-api")).toEqual([{ href: "https://github.com/Northwind/Ledger-API/issues/12", number: 12 }]);
  });
});
