import { afterEach, describe, expect, it, vi } from "vitest";

import { EXPIRED, throughTools } from "./tools";

const RUN = "0b6f3c2a-1d2e-4f3a-9b4c-5d6e7f8a9b0c";
const TOKEN = "token-of-a-signed-in-person";
const tool = (data: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data } });
const refused = (text: string) => Response.json({ jsonrpc: "2.0", id: 1, result: { isError: true, content: [{ type: "text", text }] } });
const sent = (fetch: ReturnType<typeof vi.fn>, n = 0) => {
  const [url, init] = fetch.mock.calls[n] as unknown as [string, RequestInit & { headers: Record<string, string> }];
  return { url, init, call: JSON.parse(String(init.body)) as { method: string; params: { name: string; arguments: Record<string, unknown> } } };
};

afterEach(() => vi.unstubAllGlobals());

describe("a review's calls through the swarm tools", () => {
  it("plans through swarm_plan, with the token as a bearer and only what the tool takes", async () => {
    const fetch = vi.fn(async () => tool({ config: { seats: [], until: {} }, source: "default" }));
    vi.stubGlobal("fetch", fetch);
    const answer = await throughTools(TOKEN, "/plan", "POST", JSON.stringify({ goal: "# g", size: 16, planner: "default", hosted: true }));
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({ config: { seats: [], until: {} }, source: "default" });
    const { url, init, call } = sent(fetch);
    expect(url).toBe("https://www.sharednet.ai/api/mcp");
    expect(init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(call.method).toBe("tools/call");
    expect(call.params).toEqual({ name: "swarm_plan", arguments: { goal: "# g", size: 16, hosted: true } });
  });

  it("starts through swarm_start and answers 202, as the route does", async () => {
    const fetch = vi.fn(async () => tool({ request_key: RUN, status: "queued", seats: 16, rounds: 0 }));
    vi.stubGlobal("fetch", fetch);
    const answer = await throughTools(TOKEN, "/runs", "POST", JSON.stringify({ goal: "# g", title: "t", request_key: RUN, output_language: "en", config: { seats: [] }, continue_from: RUN, stray: 1 }));
    expect(answer.status).toBe(202);
    expect(sent(fetch).call.params).toEqual({ name: "swarm_start", arguments: { goal: "# g", title: "t", config: { seats: [] }, continue_from: RUN, output_language: "en", request_key: RUN } });
  });

  it("reads a run through swarm_status and stops it through swarm_stop", async () => {
    const fetch = vi.fn(async () => tool({ request_key: RUN, status: "working", seats: 16, rounds: 0 }));
    vi.stubGlobal("fetch", fetch);
    await throughTools(TOKEN, `/runs/${RUN}`, "GET", undefined);
    await throughTools(TOKEN, `/runs/${RUN}`, "DELETE", undefined);
    expect(sent(fetch, 0).call.params).toEqual({ name: "swarm_status", arguments: { request_key: RUN } });
    expect(sent(fetch, 1).call.params).toEqual({ name: "swarm_stop", arguments: { request_key: RUN } });
  });

  it("reads a long file window by window and gives back its whole text", async () => {
    const windows = [{ text: "one ", more_from: 4 }, { text: "two ", more_from: 8 }, { text: "three", more_from: null }];
    const fetch = vi.fn(async () => tool(windows.shift()));
    vi.stubGlobal("fetch", fetch);
    const answer = await throughTools(TOKEN, `/runs/${RUN}/files/findings.json`, "GET", undefined);
    expect(answer).toEqual({ status: 200, body: null, text: "one two three" });
    expect(sent(fetch, 1).call.params.arguments).toEqual({ request_key: RUN, name: "findings.json", from: 4 });
  });

  it("turns a tool's refusal back into the route's: its code, its words, and the status the code means", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => refused("prometheus_not_invited: This account is not in the preview.")));
    expect(await throughTools(TOKEN, "/plan", "POST", "{}")).toEqual({ status: 403, body: { error: { code: "prometheus_not_invited", message: "This account is not in the preview." } } });
    vi.stubGlobal("fetch", vi.fn(async () => refused("run_not_found: This run was not found.")));
    expect((await throughTools(TOKEN, `/runs/${RUN}`, "GET", undefined)).status).toBe(404);
  });

  it("says the sign-in has ended when SharedNet no longer takes the token", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 401 })));
    expect(await throughTools(TOKEN, `/runs/${RUN}`, "GET", undefined)).toBe(EXPIRED);
  });

  it("reads an answer sent as a stream of events", async () => {
    const body = `event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: 1, result: { structuredContent: { request_key: RUN } } })}\n\n`;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { headers: { "content-type": "text/event-stream" } })));
    expect((await throughTools(TOKEN, `/runs/${RUN}`, "GET", undefined)).body).toEqual({ request_key: RUN });
  });

  it("has no record of the Room, and calls nothing for it", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await throughTools(TOKEN, `/runs/${RUN}/trace`, "GET", undefined)).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });
});
