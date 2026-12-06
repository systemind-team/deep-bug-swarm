/**
 * The repository a Review reads. Only a public GitHub repository, named the ways people paste
 * one: `owner/name`, `github.com/owner/name`, its https address, with or without `.git`, or a
 * `/tree/<ref>` page. Everything here ends up in a goal file and on agents' command lines, so
 * each part is held to the characters GitHub itself allows and nothing else is carried through.
 */
export type ReviewRepo = { owner: string; name: string; ref: string | null };

const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/;
/** A branch, tag or commit. No `..`, no leading dash or slash, nothing a shell or git reads as an option. */
const REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$/;

export const validRef = (ref: string): boolean => REF.test(ref) && !ref.includes("..") && !ref.includes("//") && !ref.endsWith("/") && !ref.endsWith(".lock");

export function parseRepo(input: string): ReviewRepo | null {
  let text = input.trim();
  if (!text || text.length > 300 || /\s/.test(text)) return null;
  text = text.replace(/^https?:\/\//i, "").replace(/^(?:www\.)?github\.com\//i, "");
  // What is left must be a path on github.com, not another host's address.
  const [path, ...rest] = text.split(/[?#]/);
  if (rest.length && !path) return null;
  const parts = (path ?? "").replace(/\/+$/, "").split("/");
  const [owner, rawName, kind, ...refParts] = parts;
  if (!owner || !rawName) return null;
  const name = rawName.replace(/\.git$/i, "");
  if (!OWNER.test(owner) || !NAME.test(name) || name === "." || name === "..") return null;
  if (kind === undefined) return { owner, name, ref: null };
  if (kind !== "tree" && kind !== "commit") return null;
  const ref = refParts.join("/");
  if (!validRef(ref)) return null;
  return { owner, name, ref };
}

export const repoSlug = (repo: Pick<ReviewRepo, "owner" | "name">): string => `${repo.owner}/${repo.name}`;
export const repoUrl = (repo: Pick<ReviewRepo, "owner" | "name">): string => `https://github.com/${repo.owner}/${repo.name}`;
