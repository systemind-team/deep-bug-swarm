import { clientDocument, siteOrigin } from "@/src/auth/oauth";

/** Who Deep Bug Swarm is to SharedNet's authorization server: this document's address is its client id. */
export const dynamic = "force-dynamic";

export function GET(request: Request): Response {
  return Response.json(clientDocument(siteOrigin(request)), { headers: { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
}
