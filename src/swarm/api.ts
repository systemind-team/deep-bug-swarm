import type { GoalModeView, GoalRunView, Wire } from "./contracts";
import { CHANGED, readWho } from "./who";

/**
 * A review is a client of SharedNet's swarm API and nothing more: it plans a team, starts a run
 * with a goal it wrote, reads the run, and reads the run's files. Every call goes through this
 * site's proxy (`/api/swarm`), with the person's own key, so a review belongs to the account whose
 * key started it, and the same run opens on sharednet.ai/review under that account.
 */
export const PROXY = "/api/swarm";
export const SHAREDNET = "https://sharednet.ai";
/** The same review on SharedNet, where its Room can be watched live and a fix sent as a pull request. */
export const onSharedNet = (key: string): string => `${SHAREDNET}/review/${encodeURIComponent(key)}`;

export type Refusal = { status: number; code: string; message: string };
export type Answer<T> = { ok: true; value: T } | { ok: false; refusal: Refusal };
export type StartRequest = { goal: string; title: string; request_key: string; output_language: "en"; config: Wire; continue_from?: string };

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const STATUSES = ["queued", "starting", "working", "passed", "failed", "cancelled"];
export const ended = (run: Pick<GoalRunView, "status">): boolean => run.status === "passed" || run.status === "failed" || run.status === "cancelled";

function isRun(value: unknown): value is GoalRunView {
  return record(value) && typeof value.request_key === "string" && STATUSES.includes(String(value.status)) && typeof value.seats === "number" && typeof value.rounds === "number"
    && (value.room === undefined || typeof value.room === "string")
    && (value.checks === undefined || (Array.isArray(value.checks) && value.checks.every((check) => record(check) && typeof check.criterion === "string" && typeof check.met === "boolean" && typeof check.missing === "string")))
    && (value.files === undefined || (Array.isArray(value.files) && value.files.every((file) => record(file) && typeof file.name === "string" && typeof file.bytes === "number")));
}
function isView(value: unknown): value is GoalModeView {
  return record(value) && typeof value.configured === "boolean" && typeof value.invited === "boolean" && record(value.agents)
    && (value.hosted === undefined || (Array.isArray(value.hosted) && value.hosted.every((kind) => typeof kind === "string")));
}
function isPlan(value: unknown): value is { config: Wire } {
  return record(value) && record(value.config) && Array.isArray(value.config.seats) && value.config.seats.every((seat) => record(seat) && typeof seat.kind === "string" && typeof seat.role === "string" && typeof seat.model === "string") && record(value.config.until);
}

const UNREACHABLE: Refusal = { status: 0, code: "unreachable", message: "This page could not reach SharedNet. Check your connection and try again." };
const NO_KEY: Refusal = { status: 401, code: "unauthenticated", message: "Sign in with SharedNet first." };

/** A call's headers: the key where the person gave one. A signed-in person's cookies go with the call on their own. */
function headers(extra?: HeadersInit): Headers | null {
  const who = readWho();
  if (!who) return null;
  const all = new Headers(extra);
  if (who.by === "key") all.set("x-sharednet-key", who.key);
  return all;
}
/** A sign-in that SharedNet no longer accepts is over: the page is told, so it asks again. */
function ended401(status: number): void {
  if (status === 401) window.dispatchEvent(new Event(CHANGED));
}

async function ask<T>(path: string, init: RequestInit | undefined, shape: (value: unknown) => value is T): Promise<Answer<T>> {
  const sent = headers(init?.headers);
  if (!sent) return { ok: false, refusal: NO_KEY };
  try {
    const response = await fetch(`${PROXY}${path}`, { cache: "no-store", ...init, headers: sent });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok && shape(body)) return { ok: true, value: body };
    ended401(response.status);
    const error = record(body) && record(body.error) ? body.error : null;
    return { ok: false, refusal: { status: response.status, code: typeof error?.code === "string" ? error.code : "unexpected", message: typeof error?.message === "string" ? error.message : "SharedNet gave an answer this page does not understand." } };
  } catch {
    return { ok: false, refusal: UNREACHABLE };
  }
}
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const readView = () => ask("", undefined, isView);
/** `kinds` narrows a team of the person's own agents to those harnesses; left out, the plan takes whichever are signed in. */
export const planTeam = (goal: string, size: number, hosted: boolean, kinds?: readonly string[]) => ask("/plan", post({ goal, size, planner: "default", ...(hosted ? { hosted: true } : {}), ...(kinds ? { kinds } : {}) }), isPlan);
export const startRun = (request: StartRequest) => ask("/runs", post(request), isRun);
export const readRun = (key: string) => ask(`/runs/${encodeURIComponent(key)}`, undefined, isRun);
export const stopRun = (key: string) => ask(`/runs/${encodeURIComponent(key)}`, { method: "DELETE" }, isRun);

export async function readFile(key: string, name: string): Promise<string | null> {
  const sent = headers();
  if (!sent) return null;
  try {
    const response = await fetch(`${PROXY}/runs/${encodeURIComponent(key)}/files/${encodeURIComponent(name)}`, { cache: "no-store", headers: sent });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/** A run's file saved to the person's disk. A link cannot carry the key, so the page reads the file and hands the browser its bytes. */
export async function download(key: string, name: string, as = name): Promise<boolean> {
  const text = await readFile(key, name);
  if (text === null) return false;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = as;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/**
 * A finished run's record of its Room. The record keeps a Room's first and last lines when there are
 * too many to keep: `said` is how many the Room had, and `gap` is the stretch of the run whose lines
 * were left out, when there is one.
 */
export type TraceRead = { seconds: number; lines: Array<{ t: number; seat: string; text: string }>; team: Array<{ name: string; role: string }>; said: number; gap: { from: number; to: number } | null };
const one = (value: string, limit: number): string => [...value.replace(/\s+/g, " ").trim()].slice(0, limit).join("");
const SEAT_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
export async function readTrace(key: string): Promise<TraceRead | null> {
  const sent = headers();
  if (!sent) return null;
  try {
    const response = await fetch(`${PROXY}/runs/${encodeURIComponent(key)}/trace`, { cache: "no-store", headers: sent });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok || !record(body) || !record(body.trace) || !Array.isArray(body.trace.messages)) return null;
    const seconds = typeof body.trace.seconds === "number" && Number.isFinite(body.trace.seconds) ? Math.max(0, body.trace.seconds) : 0;
    const lines = body.trace.messages.filter(record).flatMap((message) => (typeof message.seat === "string" && typeof message.text === "string" ? [{ t: typeof message.t === "number" && Number.isFinite(message.t) ? Math.max(0, message.t) : 0, seat: message.seat, text: one(message.text, 400) }] : []));
    const team = (Array.isArray(body.team) ? body.team : []).filter(record).flatMap((seat) => (typeof seat.name === "string" && SEAT_NAME.test(seat.name) && typeof seat.role === "string" ? [{ name: seat.name, role: seat.role }] : []));
    const kept = body.trace.messages.length;
    const total = record(body.trace.totals) && typeof body.trace.totals.messages === "number" && Number.isFinite(body.trace.totals.messages) ? Math.floor(body.trace.totals.messages) : kept;
    const said = Math.max(kept, total);
    // The record cuts from the middle: the lines either side of the cut say when the missing stretch was.
    const half = lines.length / 2;
    const gap = said > kept && lines.length === kept && Number.isInteger(half) && half >= 1 && lines[half]!.t > lines[half - 1]!.t ? { from: lines[half - 1]!.t, to: lines[half]!.t } : null;
    return { seconds, lines, team, said, gap };
  } catch {
    return null;
  }
}

/**
 * The models a review's seats run on when they are the person's own, as SharedNet Review runs them
 * (its `reviewConfig`). Codex on Luna: on a ChatGPT sign-in without cyber-permissive access, OpenAI
 * refuses a review's brief on Sol, Terra and Astra at their first turn, and Luna answers. Claude
 * Code on Opus, its strongest model on a Claude plan: the standard 64 is 64 such seats.
 */
export const OWN_MODELS: Readonly<Record<string, string>> = { codex: "gpt-6-luna", "claude-code": "opus" };

/**
 * A planned team as a review runs it. The plan is the swarm's Auto mode, made for research: it
 * holds the team to the deep-research standard, whose ledger of sources has no place in a code
 * review, so that one option is left out. The person's own seats run on `OWN_MODELS`; a team on
 * SharedNet's agents keeps its plan.
 */
export function reviewConfig(planned: Wire, until: { after: string; budget: string }): Wire {
  const { standard: _standard, ...rest } = planned as Wire & { standard?: unknown };
  void _standard;
  const seats = rest.hosted === true ? rest.seats : rest.seats.map((seat) => (OWN_MODELS[seat.kind] ? { ...seat, model: OWN_MODELS[seat.kind]! } : seat));
  return { ...rest, seats, until: { after: until.after, budget: until.budget, idle: null, count: null } } as Wire;
}

/** A fix is small work: three builders and one red seat out of the planned team, for an hour at most. */
export function fixConfig(planned: Wire): Wire {
  const team = reviewConfig(planned, { after: "1h", budget: "10M" });
  const builders = team.seats.filter((seat) => seat.role === "build").slice(0, 3);
  const red = team.seats.filter((seat) => seat.role === "red").slice(0, 1);
  return { ...team, seats: [...builders, ...red] } as Wire;
}

/** The most seats a review runs on the person's own agents: containers on one machine, 64 on SharedNet (its `LOCAL_SEATS.own`). */
export const OWN_SEATS_MOST = 64;

/** The person's own team: on Claude Code alone where it is signed in, else on whichever harness is. */
async function planOwn(goal: string, size: number): Promise<Answer<{ config: Wire }>> {
  const claude = await planTeam(goal, size, false, ["claude-code"]);
  return claude.ok || claude.refusal.code !== "agent_not_signed_in" ? claude : planTeam(goal, size, false);
}

/**
 * A team for a goal, on SharedNet's own agents where the account has them, else on the person's
 * own Codex or Claude Code plan (as containers on one machine, so 64 seats at most). `hosted` says
 * which it was, so a fix of the same review asks for the same.
 */
export async function planFor(goal: string, size: number, prefer: boolean | undefined): Promise<Answer<{ config: Wire; hosted: boolean }>> {
  const order = prefer === false ? [false, true] : [true, false];
  let first: Answer<{ config: Wire }> | null = null;
  for (const hosted of order) {
    if (!hosted && size > OWN_SEATS_MOST) continue;
    const plan = hosted ? await planTeam(goal, size, true) : await planOwn(goal, size);
    if (plan.ok) return { ok: true, value: { config: plan.value.config, hosted } };
    first ??= plan;
    // Only "this account has none of those agents" is worth asking the other way.
    if (plan.refusal.code !== "hosted_not_open" && plan.refusal.code !== "agent_not_signed_in") break;
  }
  return first && !first.ok ? first : { ok: false, refusal: UNREACHABLE };
}
