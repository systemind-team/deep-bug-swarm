import { describe, expect, it } from "vitest";

import { KEY, swarmPath } from "./paths";

const RUN = "0b6f3c2a-1d2e-4f3a-9b4c-5d6e7f8a9b0c";

describe("swarmPath", () => {
  it("passes the calls a review makes", () => {
    expect(swarmPath([], "GET")).toBe("");
    expect(swarmPath(["plan"], "POST")).toBe("/plan");
    expect(swarmPath(["runs"], "POST")).toBe("/runs");
    expect(swarmPath(["runs", RUN], "GET")).toBe(`/runs/${RUN}`);
    expect(swarmPath(["runs", RUN.toUpperCase()], "DELETE")).toBe(`/runs/${RUN}`);
    expect(swarmPath(["runs", RUN, "trace"], "GET")).toBe(`/runs/${RUN}/trace`);
    expect(swarmPath(["runs", RUN, "files", "findings.json"], "GET")).toBe(`/runs/${RUN}/files/findings.json`);
  });

  it("refuses every other call", () => {
    expect(swarmPath([], "POST")).toBeNull();
    expect(swarmPath(["plan"], "GET")).toBeNull();
    expect(swarmPath(["runs"], "GET")).toBeNull();
    expect(swarmPath(["agents", "codex"], "GET")).toBeNull();
    expect(swarmPath(["runs", "not-a-uuid"], "GET")).toBeNull();
    expect(swarmPath(["runs", RUN], "POST")).toBeNull();
    expect(swarmPath(["runs", RUN, "files", ".."], "GET")).toBeNull();
    expect(swarmPath(["runs", RUN, "files", "a..b"], "GET")).toBeNull();
    expect(swarmPath(["runs", RUN, "files", "../../x"], "GET")).toBeNull();
    expect(swarmPath(["runs", RUN, "files", "x", "y"], "GET")).toBeNull();
    expect(swarmPath(["runs", RUN, "trace"], "DELETE")).toBeNull();
  });
});

describe("KEY", () => {
  it("takes a SharedNet API key and nothing else", () => {
    expect(KEY.test(`snk_${"a".repeat(43)}`)).toBe(true);
    expect(KEY.test("snk_short")).toBe(false);
    expect(KEY.test(`rit_${"a".repeat(43)}`)).toBe(false);
    expect(KEY.test(`snk_${"a".repeat(20)} x`)).toBe(false);
  });
});
