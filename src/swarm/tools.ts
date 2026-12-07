/**
 * The swarm API for a person who signed in with SharedNet. Their token is bound to SharedNet's
 * agent endpoint, where a swarm is five tools (`swarm_plan`, `swarm_start`, `swarm_status`,
 * `swarm_file`, `swarm_stop`): the same doors as the HTTP routes an API key opens, so each call a
 * review makes has one tool that answers it. This turns a route's call into its tool's call, and
 * the tool's answer back into what the route would have said.
 *
 * A run's record of its Room (`/trace`) has no tool, so a signed-in page has no replay.
 */
import { RESOURCE } from "@/src/auth/oauth";

import type { Method } from "./paths";

export type ToolAnswer = { status: number; body: unknown; text?: string };

const refusal = (status: number, code: string, message: string): ToolAnswer => ({ status, body: { error: { code, message } } });
export const EXPIRED = refusal(401, "session_expired", "Your sign-in has ended. Sign in with SharedNet again.");
const UNREACHABLE = refusal(502, "unreachable", "SharedNet could not be reached. Try again in a minute.");

/** What a refusal's code means as an HTTP status; a code not listed is a request the swarm did not take. */
const STATUS: Record<string, number> = {
  unauthenticated: 401, prometheus_not_invited: 403, hosted_not_open: 403, forbidden: 403,
  run_not_found: 404, file_not_found: 404, not_found: 404, too_large: 413, rate_limited: 429, swarm_unavailable: 502,
};

type Called = { ok: true; data: Record<string, unknown> } | { ok: false; answer: ToolAnswer };

let calls = 0;
async function call(token: string, name: string, args: Record<string, unknown>): Promise<Called> {
  let answer: Response;
  try {
    answer = await fetch(RESOURCE, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: (calls += 1), method: "tools/call", params: { name, arguments: args } }),
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return { ok: false, answer: UNREACHABLE };
  }
  if (answer.status === 401) return { ok: false, answer: EXPIRED };
  const text = await answer.text().catch(() => "");
  // The endpoint answers in JSON, or as a stream of events whose last `data:` line is the answer.
  const json = text.trimStart().startsWith("{") ? text : (text.split("\n").filter((line) => line.startsWith("data:")).at(-1) ?? "").slice(5);
  type Reply = { result?: { isError?: boolean; content?: Array<{ text?: unknown }>; structuredContent?: unknown } };
  const read = ((): Reply | null => { try { return JSON.parse(json) as Reply; } catch { return null; } })();
  const result = read?.result;
  if (!answer.ok || !result) return { ok: false, answer: UNREACHABLE };
  if (result.isError) {
    const said = typeof result.content?.[0]?.text === "string" ? result.content[0].text : "";
    const at = said.indexOf(": ");
    const code = at > 0 && /^[a-z_]+$/.test(said.slice(0, at)) ? said.slice(0, at) : "refused";
    return { ok: false, answer: refusal(STATUS[code] ?? 400, code, at > 0 ? said.slice(at + 2) : said || "SharedNet refused this call.") };
  }
  const data = result.structuredContent;
  if (typeof data !== "object" || data === null) return { ok: false, answer: UNREACHABLE };
  return { ok: true, data: data as Record<string, unknown> };
}

const START_FIELDS = ["goal", "title", "config", "size", "hosted", "inputs", "continue_from", "follow_up", "output_language", "request_key"] as const;
/** A delivered file is read a window at a time; this is as many windows as one call reads (about 8 MB). */
const MOST_WINDOWS = 40;

/**
 * One of the proxy's calls (`swarmPath`'s answer, its method, its body) answered through the tools.
 * `target` is the path under the swarm API: "", "/plan", "/runs", "/runs/{key}", "/runs/{key}/files/{name}", "/runs/{key}/trace".
 */
export async function throughTools(token: string, target: string, method: Method, body: string | undefined): Promise<ToolAnswer> {
  let sent: Record<string, unknown> = {};
  if (body !== undefined) {
    try { sent = JSON.parse(body) as Record<string, unknown>; } catch { return refusal(400, "invalid_request", "The request was not JSON."); }
    if (typeof sent !== "object" || sent === null || Array.isArray(sent)) return refusal(400, "invalid_request", "The request was not a JSON object.");
  }
  const done = (called: Called, status = 200): ToolAnswer => (called.ok ? { status, body: called.data } : called.answer);

  // Who is asking: a signed-in person. What their account may run, SharedNet says when a team is planned.
  if (target === "") return { status: 200, body: { session: true } };
  if (target === "/plan") {
    const { goal, size, hosted } = sent;
    return done(await call(token, "swarm_plan", { goal, ...(size === undefined ? {} : { size }), ...(hosted === undefined ? {} : { hosted }) }));
  }
  if (target === "/runs") return done(await call(token, "swarm_start", Object.fromEntries(START_FIELDS.flatMap((field) => (sent[field] === undefined ? [] : [[field, sent[field]]])))), 202);

  const [, , key, part, name] = target.split("/");
  if (!key) return refusal(404, "not_found", "Deep Bug Swarm does not pass this call to SharedNet.");
  if (!part) return done(await call(token, method === "DELETE" ? "swarm_stop" : "swarm_status", { request_key: key }));
  if (part === "files" && name) {
    let text = "";
    let from = 0;
    for (let window = 0; window < MOST_WINDOWS; window += 1) {
      const read = await call(token, "swarm_file", { request_key: key, name, from });
      if (!read.ok) return read.answer;
      text += typeof read.data.text === "string" ? read.data.text : "";
      if (typeof read.data.more_from !== "number") return { status: 200, body: null, text };
      from = read.data.more_from;
    }
    return refusal(413, "too_large", "This file is larger than this page reads. Open the review on SharedNet for it.");
  }
  return refusal(404, "not_offered", "A signed-in page has no record of the Room. Open the review on SharedNet to watch it.");
}
