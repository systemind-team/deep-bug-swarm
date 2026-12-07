import { afterEach, describe, expect, it, vi } from "vitest";

import { DELETE, GET, POST } from "./route";

const KEY = `snk_${"k".repeat(43)}`;
const RUN = "0b6f3c2a-1d2e-4f3a-9b4c-5d6e7f8a9b0c";
const context = (path?: string[]) => ({ params: Promise.resolve(path ? { path } : {}) });
const request = (url: string, init: RequestInit = {}) => new Request(`https://bugs.example${url}`, init);

afterEach(() => vi.unstubAllGlobals());

describe("the swarm proxy", () => {
  it("refuses a call without a key, and never calls SharedNet", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const answer = await GET(request("/api/swarm"), context());
    expect(answer.status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a path it does not pass", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const answer = await GET(request("/api/swarm/agents/codex", { headers: { "x-sharednet-key": KEY } }), context(["agents", "codex"]));
    expect(answer.status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends the key to SharedNet as a bearer and passes the answer back without cookies", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ request_key: RUN }), { status: 202, headers: { "content-type": "application/json", "set-cookie": "session=x" } }));
    vi.stubGlobal("fetch", fetch);
    const answer = await POST(request("/api/swarm/runs", { method: "POST", headers: { "x-sharednet-key": KEY, cookie: "mine=1" }, body: "{}" }), context(["runs"]));
    expect(answer.status).toBe(202);
    expect(answer.headers.get("set-cookie")).toBeNull();
    expect(await answer.json()).toEqual({ request_key: RUN });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://www.sharednet.ai/api/prometheus/goal-mode/runs");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(init.headers.cookie).toBeUndefined();
    expect(init.body).toBe("{}");
  });

  it("passes a run's stop", async () => {
    const fetch = vi.fn(async () => Response.json({ request_key: RUN }));
    vi.stubGlobal("fetch", fetch);
    await DELETE(request(`/api/swarm/runs/${RUN}`, { method: "DELETE", headers: { "x-sharednet-key": KEY } }), context(["runs", RUN]));
    expect((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].method).toBe("DELETE");
  });

  it("calls SharedNet's swarm tools for a signed-in person, with their token and never their cookies", async () => {
    const fetch = vi.fn(async () => Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent: { request_key: RUN, status: "working", seats: 16, rounds: 0 } } }));
    vi.stubGlobal("fetch", fetch);
    const answer = await GET(request(`/api/swarm/runs/${RUN}`, { headers: { cookie: "dbs_at=tok; dbs_rt=ref" } }), context(["runs", RUN]));
    expect(answer.status).toBe(200);
    expect(await answer.json()).toMatchObject({ request_key: RUN, status: "working" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit & { headers: Record<string, string> }];
    expect(url).toBe("https://www.sharednet.ai/api/mcp");
    expect(init.headers.authorization).toBe("Bearer tok");
    expect(init.headers.cookie).toBeUndefined();
  });

  it("gets a new token with the refresh token when the old one has ended, and hands the browser the new cookies", async () => {
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/oauth2/token")) return Response.json({ access_token: "new", refresh_token: "ref2", expires_in: 3600 });
      return (init?.headers as Record<string, string>).authorization === "Bearer new" ? Response.json({ jsonrpc: "2.0", id: 1, result: { structuredContent: { request_key: RUN } } }) : new Response("", { status: 401 });
    });
    vi.stubGlobal("fetch", fetch);
    const answer = await GET(request(`/api/swarm/runs/${RUN}`, { headers: { cookie: "dbs_at=old; dbs_rt=ref" } }), context(["runs", RUN]));
    expect(answer.status).toBe(200);
    const cookies = answer.headers.getSetCookie();
    expect(cookies.some((value) => value.startsWith("dbs_at=new;"))).toBe(true);
    expect(cookies.some((value) => value.startsWith("dbs_rt=ref2;"))).toBe(true);
  });

  it("signs the browser out when SharedNet takes neither token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    const answer = await GET(request(`/api/swarm/runs/${RUN}`, { headers: { cookie: "dbs_at=old; dbs_rt=ref" } }), context(["runs", RUN]));
    expect(answer.status).toBe(401);
    expect((await answer.json()).error.code).toBe("session_expired");
    // By name: `every` over no cookies at all would also be true.
    const cleared = answer.headers.getSetCookie();
    for (const name of ["dbs_at", "dbs_rt", "dbs_in"]) {
      expect(cleared.filter((value) => value.startsWith(`${name}=`) && value.includes("Max-Age=0"))).toHaveLength(1);
    }
    expect(cleared).toHaveLength(3);
  });

  it("refuses a signed-in call that changes something from another site's page", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const answer = await POST(request("/api/swarm/runs", { method: "POST", headers: { cookie: "dbs_at=tok", origin: "https://evil.example" }, body: "{}" }), context(["runs"]));
    expect(answer.status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
    const own = await DELETE(request(`/api/swarm/runs/${RUN}`, { method: "DELETE", headers: { cookie: "dbs_at=tok" } }), context(["runs", RUN]));
    expect(own.status).toBe(403);
  });

  it("refuses a body larger than a review sends", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const answer = await POST(request("/api/swarm/plan", { method: "POST", headers: { "x-sharednet-key": KEY }, body: "x".repeat(300 * 1024) }), context(["plan"]));
    expect(answer.status).toBe(413);
  });
});
