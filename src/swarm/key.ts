/**
 * The person's SharedNet API key, kept by this browser alone (localStorage) and sent with each
 * call to this site's proxy. Nothing on the server keeps it. "Forget" removes it.
 */
import { KEY } from "./paths";

const STORE = "deep-bug-swarm:sharednet-key:v1";
export const KEYS_PAGE = "https://sharednet.ai/developers";

export function readKey(): string | null {
  try {
    const value = window.localStorage.getItem(STORE);
    return value && KEY.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function saveKey(value: string): boolean {
  const key = value.trim();
  if (!KEY.test(key)) return false;
  try {
    window.localStorage.setItem(STORE, key);
    window.dispatchEvent(new Event("deep-bug-swarm:key"));
    return true;
  } catch {
    return false;
  }
}

export function forgetKey(): void {
  try {
    window.localStorage.removeItem(STORE);
    window.dispatchEvent(new Event("deep-bug-swarm:key"));
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/** The key as a person may see it on the page: its start and its last four characters. */
export const masked = (key: string): string => `snk_…${key.slice(-4)}`;
