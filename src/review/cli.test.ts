import { describe, expect, it } from "vitest";

import { folderRepo, linesFromBytes, localAgents, planBody, reviewSummary, sourceOf } from "./cli";
import type { ReviewFindings } from "./findings";
import { reviewGoal } from "./goal";
import { recommendTier, tierLabel, tierNamed, TIERS } from "./tiers";
import type { Verification } from "./verify";

describe("sourceOf", () => {
  it("takes a folder that is there as a folder, and anything else as a GitHub repository", () => {
    expect(sourceOf("../work/app", (path) => path === "../work/app")).toEqual({ kind: "folder", path: "../work/app" });
    expect(sourceOf("github.com/o/r", () => false)).toEqual({ kind: "github", repo: { owner: "o", name: "r", ref: null } });
    expect(sourceOf("not a repository", () => false)).toBeNull();
  });
});

describe("folderRepo", () => {
  const commit = "c".repeat(40);
  it("reviews a folder as its GitHub origin, at its commit", () => {
    expect(folderRepo({ origin: "https://github.com/o/r.git", name: "r", commit })).toEqual({ owner: "o", name: "r", ref: commit });
    expect(folderRepo({ origin: "git@github.com:o/r.git", name: "r", commit })).toEqual({ owner: "o", name: "r", ref: commit });
  });
  it("names a folder with no GitHub origin local/<name>, in characters a goal may carry", () => {
    expect(folderRepo({ origin: null, name: "my app", commit })).toEqual({ owner: "local", name: "my-app", ref: commit });
    expect(folderRepo({ origin: "https://gitlab.com/o/r", name: ".hidden", commit }).owner).toBe("local");
    expect(folderRepo({ origin: null, name: "...", commit }).name).toBe("repository");
  });
});

describe("sizes", () => {
  it("are medium, high and pro: 32, 64 and 128 agents", () => {
    expect(TIERS.map((tier) => [tier.name, tier.agents])).toEqual([["medium", 32], ["high", 64], ["pro", 128]]);
    expect(tierLabel(TIERS[1]!)).toBe("High · 64");
  });
  it("are named by name or by number", () => {
    expect(tierNamed("High")?.agents).toBe(64);
    expect(tierNamed("128")?.name).toBe("pro");
    expect(tierNamed("16")).toBeNull();
  });
  it("follow the size of the repository", () => {
    expect(recommendTier(0).name).toBe("medium");
    expect(recommendTier(30_000).name).toBe("medium");
    expect(recommendTier(30_001).name).toBe("high");
    expect(recommendTier(2_000_000).name).toBe("pro");
    expect(linesFromBytes(3_500_000)).toBe(100_000);
  });
});

describe("planBody and localAgents", () => {
  it("asks SharedNet for SharedNet's own agents only when the person pays for them", () => {
    expect(planBody("goal", TIERS[0]!, "own")).toEqual({ goal: "goal", size: 32, planner: "default" });
    expect(planBody("goal", TIERS[2]!, "hosted")).toEqual({ goal: "goal", size: 128, planner: "default", hosted: true });
  });
  it("seats the size's number of agents on this machine, with the model when one is named", () => {
    expect(localAgents(TIERS[0]!, "codex", null)).toHaveLength(32);
    expect(localAgents(TIERS[1]!, "claude-code", "claude-opus-5-5").every((agent) => agent === "claude-code:claude-opus-5-5")).toBe(true);
  });
});

describe("reviewGoal for a clone already made, and with a lens", () => {
  const commit = "c".repeat(40);
  it("tells the swarm not to clone again, and names a folder with no origin as a folder", () => {
    const goal = reviewGoal({ repo: { owner: "local", name: "app", ref: commit }, cloned: commit });
    expect(goal).toContain("Repository: the folder `app`");
    expect(goal).toContain(`already cloned in \`repo/\` in the workspace, at commit \`${commit}\``);
    expect(goal).not.toContain("git clone");
  });
  it("keeps a GitHub repository's address when the clone was made for the swarm", () => {
    const goal = reviewGoal({ repo: { owner: "o", name: "r", ref: commit }, cloned: commit });
    expect(goal).toContain("Repository: https://github.com/o/r");
    expect(goal).toContain(`Ref: ${commit}`);
  });
  it("reads machine-learning code only when asked to", () => {
    const repo = { owner: "o", name: "r", ref: null };
    expect(reviewGoal({ repo })).not.toContain("machine-learning");
    expect(reviewGoal({ repo, lenses: ["ml"] })).toContain("evaluation on data the model trained on");
  });
});

describe("reviewSummary", () => {
  const finding = (id: string, title: string) => ({
    id,
    severity: "high" as const,
    category: "correctness" as const,
    title,
    file: "src/a.ts",
    line: 3,
    summary: "s",
    impact: null,
    cost: null,
    excerpt: { start: 3, lines: ["x"] },
    proof: { command: "c", output: "o", patch: "p" },
    foundBy: null,
    provedBy: null,
  });
  const review: ReviewFindings = { repository: "https://github.com/o/r", commit: "c".repeat(40), suspected: 9, dismissed: 7, findings: [finding("F-01", "A | pipe"), finding("F-02", "Plants its bug")] };
  const run = (id: string, verdict: "reproduced" | "not_reproduced", testOnly: boolean) => ({ id, verdict, exit: 1, secs: 1, changed: [], test_only: testOnly, output: "" });
  const verification: Verification = {
    version: 1,
    repository: review.repository,
    commit: review.commit,
    image: "i",
    setup: { ok: true, exit: 0, secs: 2, output: "" },
    offline: true,
    runs: [run("F-01", "reproduced", true), run("F-02", "reproduced", false)],
    counts: { reproduced: 2, not_reproduced: 0, patch_failed: 0, timeout: 0, not_runnable: 0, unverifiable: 0 },
    started: "",
    ended: "",
  };
  it("lists every finding with what happened when its proof ran again", () => {
    const page = reviewSummary({ review, verification, tier: TIERS[0]!, where: "local", link: null });
    expect(page).toContain("2 proved bugs out of 9 suspects, 7 dismissed.");
    expect(page).toContain("2 of 2 failed as reported");
    expect(page).toContain("| F-01 | high | A \\| pipe | `src/a.ts:3` | reproduced |");
    expect(page).toContain("reproduced (patch changes code: read it)");
    expect(page).toContain("- `verified.json`");
  });
  it("says so when nothing was run again", () => {
    const page = reviewSummary({ review, verification: null, tier: TIERS[2]!, where: "cloud", link: "https://sharednet.ai/review/k" });
    expect(page).toContain("were not run again");
    expect(page).toContain("on SharedNet. The run: https://sharednet.ai/review/k");
    expect(page).not.toContain("verified.json");
  });
});
