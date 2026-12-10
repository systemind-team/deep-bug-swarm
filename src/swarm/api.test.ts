import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { fixConfig, OWN_MODELS, planFor, reviewConfig } from "./api";
import type { Wire } from "./contracts";

vi.mock("./who", () => ({ CHANGED: "deep-bug-swarm:key", readWho: () => ({ by: "key", key: "snk_test" }) }));

const seats = (kind: string, model: string, role: string, count: number) => Array.from({ length: count }, () => ({ kind, role, model }));
const team = (list: Wire["seats"], hosted = false): Wire => ({ seats: list, until: { after: "2h", budget: "20M", idle: null, count: null }, web_search: "live", turn_limit: "unlimited", routing: "mentions-only", memory: "long", standard: "deep", ...(hosted ? { hosted: true } : {}) });

describe("the team a review runs", () => {
  it("runs the person's own Claude Code seats on Opus and Codex seats on Luna, each keeping its part", () => {
    // SharedNet's Auto team of 64 on Claude Code: 48 Sonnet and 4 Opus build, 12 Opus red.
    const claude = reviewConfig(team([...seats("claude-code", "sonnet", "build", 48), ...seats("claude-code", "opus", "build", 4), ...seats("claude-code", "opus", "red", 12)]), { after: "4h", budget: "200M" });
    expect(new Set(claude.seats.map((seat) => seat.model))).toEqual(new Set([OWN_MODELS["claude-code"]]));
    expect(claude.seats.filter((seat) => seat.role === "red")).toHaveLength(12);
    expect(claude.until).toEqual({ after: "4h", budget: "200M", idle: null, count: null });
    expect(claude).not.toHaveProperty("standard");
    const codex = reviewConfig(team([...seats("codex", "gpt-6.1-terra", "build", 3), ...seats("codex", "gpt-6.1-sol", "red", 1)]), { after: "2h", budget: "50M" });
    expect(codex.seats.map((seat) => [seat.role, seat.model])).toEqual([["build", "gpt-6-luna"], ["build", "gpt-6-luna"], ["build", "gpt-6-luna"], ["red", "gpt-6-luna"]]);
  });

  it("leaves a team on SharedNet's agents as planned, and a fix keeps the review's models", () => {
    const hosted = team([...seats("codex", "gpt-6.1-sol", "build", 2), ...seats("gemini", "gemini-4-argon", "red", 1)], true);
    expect(reviewConfig(hosted, { after: "2h", budget: "100M" }).seats).toEqual(hosted.seats);
    const fix = fixConfig(team([...seats("claude-code", "sonnet", "build", 13), ...seats("claude-code", "opus", "red", 3)]));
    expect(fix.seats.map((seat) => [seat.role, seat.model])).toEqual([["build", "opus"], ["build", "opus"], ["build", "opus"], ["red", "opus"]]);
  });
});

describe("planning a review", () => {
  let asked: Array<Record<string, unknown>> = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const refusal = (code: string) => answer(code === "hosted_not_open" ? 403 : 409, { error: { code, message: code } });
  const planned = { config: team(seats("claude-code", "opus", "build", 2)) };

  beforeEach(() => {
    asked = [];
    vi.stubGlobal("window", { dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());
  const reply = (decide: (body: Record<string, unknown>) => Response) =>
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      asked.push(body);
      return decide(body);
    }));

  it("plans 64 of the person's own agents on Claude Code where SharedNet's are not open to them", async () => {
    reply((body) => (body.hosted ? refusal("hosted_not_open") : answer(200, planned)));
    const plan = await planFor("# Code review: a/b", 64, undefined);
    expect(plan).toMatchObject({ ok: true, value: { hosted: false } });
    expect(asked).toEqual([expect.objectContaining({ size: 64, hosted: true }), expect.objectContaining({ size: 64, kinds: ["claude-code"] })]);
    expect(asked[1]).not.toHaveProperty("hosted");
  });

  it("falls back to whichever harness is signed in when Claude Code is not, and never asks for 128 of one's own", async () => {
    reply((body) => (body.hosted ? refusal("hosted_not_open") : body.kinds ? refusal("agent_not_signed_in") : answer(200, planned)));
    expect(await planFor("# Code review: a/b", 16, false)).toMatchObject({ ok: true, value: { hosted: false } });
    expect(asked.map((body) => body.kinds ?? null)).toEqual([["claude-code"], null]);
    asked = [];
    const large = await planFor("# Code review: a/b", 128, undefined);
    expect(large).toMatchObject({ ok: false, refusal: { code: "hosted_not_open" } });
    expect(asked).toEqual([expect.objectContaining({ size: 128, hosted: true })]);
  });

  it("asks no other harness when Claude Code's plan is refused for anything but a missing sign-in", async () => {
    reply(() => answer(401, { error: { code: "unauthenticated", message: "unauthenticated" } }));
    expect(await planFor("# Code review: a/b", 16, false)).toMatchObject({ ok: false, refusal: { code: "unauthenticated" } });
    expect(asked).toEqual([expect.objectContaining({ size: 16, kinds: ["claude-code"] })]);
  });
});
