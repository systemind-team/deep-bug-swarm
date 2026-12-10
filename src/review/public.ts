import type { ReviewRepo } from "./repo";

type Repo = Pick<ReviewRepo, "owner" | "name">;

/** This site's own question to git (`app/api/github/public/route.ts`). */
export const PUBLIC_ROUTE = "/api/github/public";

/**
 * Whether anyone may clone the repository without signing in, as the swarm's agents clone it: asked of git itself
 * (`info/refs`, the first thing `git clone` asks), with no token. Git answers 200 for a public repository and 401 for a
 * private one or none. Null where it said neither. github.com gives a browser no CORS header for this answer, so only a
 * server can ask.
 */
export async function cloneable(repo: Repo): Promise<boolean | null> {
  try {
    const response = await fetch(`https://github.com/${repo.owner}/${repo.name}.git/info/refs?service=git-upload-pack`, { headers: { "user-agent": "deep-bug-swarm" }, cache: "no-store" });
    // Only the status is wanted, not the list of every branch and tag.
    void response.body?.cancel().catch(() => undefined);
    return response.status === 200 ? true : response.status === 401 ? false : null;
  } catch {
    return null;
  }
}

/**
 * Whether GitHub has a public repository by this name, asked from the browser. GitHub's API is asked first. It answers an
 * address that has asked it sixty times this hour with 403, whatever the repository; then, or offline, this site asks git
 * (`cloneable`), whose answer is not counted against those sixty. False for a private repository too: neither shows one to
 * anybody who has not signed in. Null where neither said: then the swarm finds out.
 */
export async function onGitHub(owner: string, name: string): Promise<boolean | null> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${name}`, { headers: { accept: "application/vnd.github+json" } });
    if (response.ok) return true;
    if (response.status === 404) return false;
  } catch {
    // Asked of git, below.
  }
  try {
    const answer: unknown = await (await fetch(`${PUBLIC_ROUTE}?repo=${owner}/${name}`, { cache: "no-store" })).json();
    const open = typeof answer === "object" && answer !== null ? (answer as { public?: unknown }).public : null;
    return typeof open === "boolean" ? open : null;
  } catch {
    return null;
  }
}
