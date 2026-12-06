import { KEY, swarmPath, type Method } from "@/src/swarm/paths";

/**
 * The one server part of Deep Bug Swarm: it passes a review's calls to SharedNet's swarm API with
 * the person's own API key, which their browser keeps and sends in `x-sharednet-key`. The key goes
 * to SharedNet as a bearer and nowhere else: it is not stored, logged or returned. The browser
 * cannot call SharedNet itself, since the swarm API answers its own pages only.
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

async function pass(request: Request, context: Context, method: Method): Promise<Response> {
  const { path } = await context.params;
  const target = swarmPath(path ?? [], method);
  if (target === null) return refuse(404, "not_found", "Deep Bug Swarm does not pass this call to SharedNet.");
  const key = request.headers.get("x-sharednet-key")?.trim() ?? "";
  if (!KEY.test(key)) return refuse(401, "unauthenticated", "Add your SharedNet API key first. It starts with snk_.");

  let body: string | undefined;
  if (method === "POST") {
    body = await request.text();
    if (body.length > MOST_BODY) return refuse(413, "too_large", "That request is larger than a review sends.");
  }
  const query = new URL(request.url).search;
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

type Context = { params: Promise<{ path?: string[] }> };
export const GET = (request: Request, context: Context) => pass(request, context, "GET");
export const POST = (request: Request, context: Context) => pass(request, context, "POST");
export const DELETE = (request: Request, context: Context) => pass(request, context, "DELETE");
