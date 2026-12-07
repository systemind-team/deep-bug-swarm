import { createHash, randomBytes } from "node:crypto";

/**
 * Signing in with SharedNet. Deep Bug Swarm is a public OAuth client of SharedNet's authorization
 * server: it has no secret, it proves each sign-in with PKCE, and it is known by the address of its
 * own client document (`/oauth/client.json`), which SharedNet fetches. The token it receives is
 * the person's, bound to SharedNet's agent endpoint (`/api/mcp`), where the swarm tools are.
 *
 * Nothing is stored on a server: the tokens live in the person's browser as HttpOnly cookies and
 * pass through this site's proxy on each call.
 */
export const SHAREDNET_API = (process.env.SHAREDNET_URL ?? "https://www.sharednet.ai").replace(/\/+$/, "");
export const AUTHORIZE = `${SHAREDNET_API}/api/auth/oauth2/authorize`;
export const TOKEN = `${SHAREDNET_API}/api/auth/oauth2/token`;
export const REVOKE = `${SHAREDNET_API}/api/auth/oauth2/revoke`;
export const RESOURCE = `${SHAREDNET_API}/api/mcp`;
export const SCOPE = "openid profile email offline_access";

/** The cookies: the sign-in in flight, the two tokens, and a mark the page may read to know it is signed in. */
export const FLIGHT = "dbs_oauth";
export const ACCESS = "dbs_at";
export const REFRESH = "dbs_rt";
export const MARK = "dbs_in";
const REFRESH_DAYS = 30;

/** This site's own address: where SharedNet fetches the client document and sends the person back. */
export function siteOrigin(request: Request): string {
  const set = process.env.SITE_URL?.trim().replace(/\/+$/, "");
  if (set) return set;
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
export const clientId = (origin: string): string => `${origin}/oauth/client.json`;
export const callback = (origin: string): string => `${origin}/auth/callback`;

/** The client document, as the MCP authorization profile reads it. */
export function clientDocument(origin: string) {
  return {
    client_id: clientId(origin),
    client_name: "Deep Bug Swarm",
    client_uri: origin,
    redirect_uris: [callback(origin)],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

export function pkce(): { verifier: string; challenge: string; state: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url"), state: randomBytes(16).toString("base64url") };
}

/** Where a sign-in may return to: a path on this site, never another address. */
export function safeNext(value: string | null): string {
  return value && /^\/(?!\/)[A-Za-z0-9\-._~/?=&%#]*$/.test(value) && value.length <= 300 ? value : "/";
}

export type Tokens = { access: string; refresh: string | null; seconds: number };

async function tokens(body: URLSearchParams): Promise<Tokens | null> {
  try {
    const answer = await fetch(TOKEN, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body, cache: "no-store", redirect: "manual" });
    const read: unknown = await answer.json().catch(() => null);
    if (!answer.ok || typeof read !== "object" || read === null) return null;
    const { access_token: access, refresh_token: refresh, expires_in: seconds } = read as Record<string, unknown>;
    if (typeof access !== "string" || !access) return null;
    return { access, refresh: typeof refresh === "string" && refresh ? refresh : null, seconds: typeof seconds === "number" && seconds > 0 ? Math.floor(seconds) : 3600 };
  } catch {
    return null;
  }
}

export const exchange = (origin: string, code: string, verifier: string) =>
  tokens(new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: callback(origin), client_id: clientId(origin), code_verifier: verifier, resource: RESOURCE }));
export const renew = (origin: string, refresh: string) =>
  tokens(new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: clientId(origin), resource: RESOURCE }));

/** A cookie's value out of a request, or null. */
export function cookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) {
      try { return decodeURIComponent(part.slice(at + 1).trim()); } catch { return null; }
    }
  }
  return null;
}

const secure = (origin: string): string => (origin.startsWith("https://") ? "; Secure" : "");
const set = (origin: string, name: string, value: string, seconds: number, http = true, path = "/"): string =>
  `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${seconds}; SameSite=Lax${http ? "; HttpOnly" : ""}${secure(origin)}`;

/** The cookies that hold a sign-in: the access token for as long as it lasts, the refresh token and the mark for thirty days. */
export function signedIn(origin: string, held: Tokens, refreshBefore: string | null = null): string[] {
  const refresh = held.refresh ?? refreshBefore;
  const days = REFRESH_DAYS * 24 * 3600;
  return [
    set(origin, ACCESS, held.access, Math.max(60, held.seconds - 30)),
    ...(refresh ? [set(origin, REFRESH, refresh, days)] : []),
    set(origin, MARK, "1", refresh ? days : Math.max(60, held.seconds - 30), false),
  ];
}
export const signedOut = (origin: string): string[] => [set(origin, ACCESS, "", 0), set(origin, REFRESH, "", 0), set(origin, MARK, "", 0, false)];
export const flight = (origin: string, value: string): string => set(origin, FLIGHT, value, 600, true, "/auth");
export const landed = (origin: string): string => set(origin, FLIGHT, "", 0, true, "/auth");
