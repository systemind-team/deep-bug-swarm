import { cloneable } from "@/src/review/public";
import { parseRepo } from "@/src/review/repo";

/**
 * GET `?repo=owner/name`: whether anyone may clone that repository without signing in (`public`: true, false, or null
 * where git did not say). The start page asks only where GitHub's API did not answer it (`onGitHub`), so that a private
 * repository is not started as a public one that the swarm can never clone. No credential is read or sent.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  const repo = parseRepo(new URL(request.url).searchParams.get("repo") ?? "");
  if (!repo) return Response.json({ error: { code: "bad_request", message: "Name a GitHub repository as owner/name." } }, { status: 400, headers: NO_STORE });
  return Response.json({ public: await cloneable(repo) }, { headers: NO_STORE });
}
