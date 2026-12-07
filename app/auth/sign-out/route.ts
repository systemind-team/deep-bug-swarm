import { ACCESS, cookie, REFRESH, REVOKE, clientId, signedOut, siteOrigin } from "@/src/auth/oauth";

/**
 * Signing out: the tokens are removed from this browser, and the refresh token is revoked on
 * SharedNet, so nothing can get a new access token with it. The access token itself is a signed
 * token that SharedNet takes until it expires, an hour at most after it was issued.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const origin = siteOrigin(request);
  // A page of another site cannot sign a person out of this one.
  const from = request.headers.get("origin");
  if (from && from !== origin) return Response.json({ error: { code: "forbidden", message: "This call comes from another site." } }, { status: 403 });
  for (const [name, hint] of [[REFRESH, "refresh_token"], [ACCESS, "access_token"]] as const) {
    const token = cookie(request, name);
    if (!token) continue;
    await fetch(REVOKE, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token, token_type_hint: hint, client_id: clientId(origin) }), cache: "no-store" }).catch(() => null);
  }
  const headers = new Headers({ "cache-control": "no-store", "content-type": "application/json" });
  for (const value of signedOut(origin)) headers.append("set-cookie", value);
  return new Response(JSON.stringify({ signed_out: true }), { status: 200, headers });
}
