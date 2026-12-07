/**
 * The reviews this browser started, newest first: what the start page lists, and how a review's
 * page knows whose agents ran it. It is a convenience of one browser and nothing depends on it:
 * a review is its run on SharedNet, found by its address with the same key on any device.
 */
export type Recent = { key: string; repo: string; hosted: boolean; size: number; at: string };
const STORE = "deep-bug-swarm:recent:v1";
const KEEP = 20;

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function recentReviews(): Recent[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORE) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is Recent => record(item) && typeof item.key === "string" && typeof item.repo === "string" && typeof item.hosted === "boolean" && typeof item.size === "number" && typeof item.at === "string").slice(0, KEEP);
  } catch {
    return [];
  }
}

export function rememberReview(entry: Recent): void {
  try {
    window.localStorage.setItem(STORE, JSON.stringify([entry, ...recentReviews().filter((item) => item.key !== entry.key)].slice(0, KEEP)));
  } catch {
    // A browser that keeps nothing still runs the review; it only cannot list it later.
  }
}

export const recentOf = (key: string): Recent | null => recentReviews().find((item) => item.key === key) ?? null;

/** Takes back a review that was listed when its start was sent and then refused. */
export function forgetReview(key: string): void {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(recentReviews().filter((item) => item.key !== key)));
  } catch {
    // Nothing was kept, so there is nothing to take back.
  }
}
