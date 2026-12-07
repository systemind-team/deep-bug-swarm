import type { Answer, Refusal } from "./api";
import type { GoalRunView } from "./contracts";

/**
 * A review whose start has been sent and not answered yet.
 *
 * The start page opens the review's page as soon as SharedNet has planned a team: by then the
 * account is known to be allowed a swarm of that size, so the start itself is nearly always
 * accepted, and the person need not wait on this page for it. The review's page takes the answer
 * from here. If the start is refused after all, it sends the person back with the refusal, and the
 * start page says why (`refused`, `takeRefusal`).
 *
 * The promise lives in this module, so it lasts as long as the page does and is gone after a
 * reload. A review's page that finds none treats a review this browser started a moment ago as
 * still on its way (`STARTING_GRACE_MS`), and after that believes what SharedNet says.
 */
export type StartAnswer = Answer<GoalRunView>;

/** How long after a start a review's page reads "not found" as "not there yet". */
export const STARTING_GRACE_MS = 30_000;

const REFUSED = "deep-bug-swarm:refused:v1";
let sending: { key: string; answer: Promise<StartAnswer> } | null = null;

export function sent(key: string, answer: Promise<StartAnswer>): void {
  sending = { key, answer };
}

/** The answer to this review's start, if this page sent it and has not been reloaded since. */
export function startingOf(key: string): Promise<StartAnswer> | null {
  return sending?.key === key ? sending.answer : null;
}

/** Keeps a refusal for the start page to show, across the way back to it. */
export function refused(refusal: Refusal): void {
  try {
    window.sessionStorage.setItem(REFUSED, JSON.stringify(refusal));
  } catch {
    // Without it the start page says nothing, and the person presses the button again.
  }
}

/** The refusal kept by `refused`, once. */
export function takeRefusal(): Refusal | null {
  try {
    const held: unknown = JSON.parse(window.sessionStorage.getItem(REFUSED) ?? "null");
    window.sessionStorage.removeItem(REFUSED);
    if (typeof held !== "object" || held === null) return null;
    const { status, code, message } = held as Record<string, unknown>;
    return typeof status === "number" && typeof code === "string" && typeof message === "string" ? { status, code, message } : null;
  } catch {
    return null;
  }
}
