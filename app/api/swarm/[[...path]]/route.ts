import { ACCESS, cookie, REFRESH, renew, signedIn, signedOut, siteOrigin } from "@/src/auth/oauth";
import { KEY, swarmPath, type Method } from "@/src/swarm/paths";
import { EXPIRED, throughTools } from "@/src/swarm/tools";

/**
 * The one server part of Deep Bug Swarm that speaks to the swarm: it passes a review's calls to
 * SharedNet as the person who is asking, and holds nothing.
 *
 * - A person who signed in with SharedNet: their token is in an HttpOnly cookie of their browser.
 *   The call goes to SharedNet's swarm tools with it (`src/swarm/tools.ts`).
 * - A person who gave an API key: their browser keeps it and sends it in `x-sharednet-key`. The
 *   call goes to the swarm API's HTTP routes with the key as a bearer.
 *
 * Neither is stored, logged or returned. The browser cannot call SharedNet itself, since the swarm
 * API answers its own pages only.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BASE = (process.env.SHAREDNET_URL ?? "https://www.sharednet.ai").replace(/\/+$/, "");
const API = `${BASE}/api/prometheus/goal-mode`;
/** A review's goal is about 10 KB; a fix's plan and goal together are less. */
const MOST_BODY = 256 * 1024;
const PASSED = ["content-type", "content-disposition", "retry-after"];

const refuse = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

async function withKey(key: string, target: string, method: Method, body: string | undefined, query: string): Promise<Response> {
  try {
    const answer = await fetch(`${API}${target}${query.length <= 200 ? query : ""}`, {
      method,
      headers: { authorization: `Bearer ${key}`, accept: "application/json, text/plain, */*", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body,
      cache: "no-store",
      redirect: "manual",
    });
    const headers = new Headers({ "cache-control": "no-store" });
    for (const name of PASSED) {
      const value = answer.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(answer.body, { status: answer.status, headers });
  } catch {
    return refuse(502, "unreachable", "SharedNet could not be reached. Try again in a minute.");
  }
}

async function signedInCall(request: Request, target: string, method: Method, body: string | undefined): Promise<Response> {
  const origin = siteOrigin(request);
  const refresh = cookie(request, REFRESH);
  let token = cookie(request, ACCESS);
  const cookies: string[] = [];
  // The access token lasts an hour or so; the refresh token gets the next one without asking the person.
  const again = async (): Promise<boolean> => {
    const tokens = refresh ? await renew(origin, refresh) : null;
    if (!tokens) return false;
    token = tokens.access;
    cookies.push(...signedIn(origin, tokens, refresh));
    return true;
  };
  if (!token && !(await again())) return refuse(401, "unauthenticated", "Sign in with SharedNet first.");
  let answer = await throughTools(token!, target, method, body);
  if (answer === EXPIRED && cookies.length === 0 && (await again())) answer = await throughTools(token!, target, method, body);
  if (answer === EXPIRED) cookies.splice(0, cookies.length, ...signedOut(origin));

  const headers = new Headers({ "cache-control": "no-store", "content-type": answer.text === undefined ? "application/json" : "text/plain; charset=utf-8" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(answer.text ?? JSON.stringify(answer.body), { status: answer.status, headers });
}

async function pass(request: Request, context: Context, method: Method): Promise<Response> {
  const { path } = await context.params;
  const target = swarmPath(path ?? [], method);
  if (target === null) return refuse(404, "not_found", "Deep Bug Swarm does not pass this call to SharedNet.");
  const key = request.headers.get("x-sharednet-key")?.trim() ?? "";
  const session = !key && Boolean(cookie(request, ACCESS) || cookie(request, REFRESH));
  if (key && !KEY.test(key)) return refuse(401, "unauthenticated", "That is not a SharedNet API key. It starts with snk_.");
  if (!key && !session) return refuse(401, "unauthenticated", "Sign in with SharedNet first.");
  // A cookie is sent by the browser on its own, so a call that changes something must come from this site's own pages.
  if (session && method !== "GET") {
    const from = request.headers.get("origin");
    if (from !== siteOrigin(request)) return refuse(403, "forbidden", "This call comes from another site.");
  }

  let body: string | undefined;
  if (method === "POST") {
    body = await request.text();
    if (body.length > MOST_BODY) return refuse(413, "too_large", "That request is larger than a review sends.");
  }
  return key ? withKey(key, target, method, body, new URL(request.url).search) : signedInCall(request, target, method, body);
}

type Context = { params: Promise<{ path?: string[] }> };
export const GET = (request: Request, context: Context) => pass(request, context, "GET");
export const POST = (request: Request, context: Context) => pass(request, context, "POST");
export const DELETE = (request: Request, context: Context) => pass(request, context, "DELETE");
