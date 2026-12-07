/**
 * Who a review's calls are made as, as this browser knows it. A person signs in with SharedNet
 * (their tokens are HttpOnly cookies the page cannot read; a plain cookie beside them says they are
 * there), or gives an API key, which the browser keeps. A key, where there is one, is what is used.
 */
import { readKey } from "./key";

export type Who = { by: "key"; key: string } | { by: "session" } | null;

const MARK = "dbs_in";
export const CHANGED = "deep-bug-swarm:key";

export function signedIn(): boolean {
  try {
    return document.cookie.split(";").some((part) => part.trim() === `${MARK}=1`);
  } catch {
    return false;
  }
}

export function readWho(): Who {
  const key = readKey();
  if (key) return { by: "key", key };
  return signedIn() ? { by: "session" } : null;
}

/** Where signing in starts; `next` is the page to come back to. */
export const signInUrl = (next: string): string => `/auth/start?next=${encodeURIComponent(next)}`;

export async function signOut(): Promise<void> {
  try {
    await fetch("/auth/sign-out", { method: "POST", cache: "no-store" });
  } catch {
    // The cookies go when they expire.
  }
  window.dispatchEvent(new Event(CHANGED));
}
