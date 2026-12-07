import { AUTHORIZE, callback, clientId, flight, pkce, RESOURCE, safeNext, SCOPE, siteOrigin } from "@/src/auth/oauth";

/** The start of a sign-in: remember what proves it is ours, then send the person to SharedNet. */
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  const origin = siteOrigin(request);
  const { verifier, challenge, state } = pkce();
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const query = new URLSearchParams({ response_type: "code", client_id: clientId(origin), redirect_uri: callback(origin), code_challenge: challenge, code_challenge_method: "S256", scope: SCOPE, state, resource: RESOURCE });
  const headers = new Headers({ location: `${AUTHORIZE}?${query}`, "cache-control": "no-store" });
  headers.append("set-cookie", flight(origin, JSON.stringify({ state, verifier, next })));
  return new Response(null, { status: 302, headers });
}
