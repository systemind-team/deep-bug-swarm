import { cookie, exchange, FLIGHT, landed, safeNext, signedIn, siteOrigin } from "@/src/auth/oauth";

/** SharedNet sends the person back here with a code. It is exchanged for their tokens, which go into cookies only their browser holds. */
export const dynamic = "force-dynamic";

function back(origin: string, path: string, cookies: string[]): Response {
  const headers = new Headers({ location: `${origin}${path}`, "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return new Response(null, { status: 302, headers });
}

export async function GET(request: Request): Promise<Response> {
  const origin = siteOrigin(request);
  const url = new URL(request.url);
  let held: { state?: unknown; verifier?: unknown; next?: unknown } = {};
  try { held = JSON.parse(cookie(request, FLIGHT) ?? "{}") as typeof held; } catch { held = {}; }
  const next = safeNext(typeof held.next === "string" ? held.next : null);
  const failed = (why: string) => back(origin, `/?signin=${why}`, [landed(origin)]);

  // The person said no on SharedNet, or SharedNet refused the request.
  if (url.searchParams.get("error")) return failed(url.searchParams.get("error") === "access_denied" ? "declined" : "failed");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || typeof held.state !== "string" || typeof held.verifier !== "string" || state !== held.state) return failed("failed");
  const tokens = await exchange(origin, code, held.verifier);
  if (!tokens) return failed("failed");
  return back(origin, next, [landed(origin), ...signedIn(origin, tokens)]);
}
