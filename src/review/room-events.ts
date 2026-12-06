/**
 * A review's Room, read as what the page draws while the swarm works: who took which area, which
 * suspects were raised, and which of them were proved or dismissed.
 *
 * The goal asks for four words (`ROOM_WORDS` in `goal.ts`): a line that takes an area starts with
 * `CLAIM`, and a suspect is raised, proved and dismissed under one id by `SUSPECT`, `PROVED` and
 * `DISMISSED`. Only those lines are counted. A line in free prose is still sorted by what it seems
 * to say, so it gets its colour on the timeline, but it names no suspect and adds to no count: a
 * count read out of prose was wrong by four to one in the first real review.
 *
 * Every line was written by an agent, so all of it is untrusted text: cut to a length, never
 * interpreted, and an id is taken only when it looks like one. Pure, so it is the same reading for a
 * live Room and for a finished run's trace.
 */

export type EventKind = "claim" | "suspect" | "proved" | "dismissed" | "talk";

/** One Room line as the page uses it. `at` is seconds from the start of the run. */
export type RoomEvent = {
  key: string;
  at: number;
  /** The seat that said it, by its name in the Room; null when the Room does not say. */
  who: string | null;
  kind: EventKind;
  /** The suspect this line raises or settles, when it says so in the goal's words. */
  suspect: string | null;
  /** The seats it addresses, in the order named. */
  to: string[];
  text: string;
  /** It starts with one of the goal's four words, so it counts. */
  worded: boolean;
};

export type SuspectState = "open" | "proved" | "dismissed";
export type Suspect = {
  id: string;
  state: SuspectState;
  /** Who raised it and when; null for one that was settled without its raising line being seen. */
  by: string | null;
  at: number | null;
  /** `file:line` as the raiser wrote it, when the line starts with one. */
  where: string | null;
  what: string;
  settledBy: string | null;
  settledAt: number | null;
  /** The keys of the lines that raised and settled it, for drawing the link between them. */
  raisedKey: string | null;
  settledKey: string | null;
};

export type SeatWork = {
  name: string;
  /** What it last said it took, in its own words. */
  area: string | null;
  lines: number;
  lastAt: number | null;
};

export type SwarmWork = {
  seats: SeatWork[];
  suspects: Suspect[];
  counts: { claims: number; suspects: number; proved: number; dismissed: number; open: number };
  /** True once any line used the goal's words; without one, the counts say nothing and are not shown. */
  counted: boolean;
};

const TEXT_MAX = 400;
const AREA_MAX = 90;
const WHAT_MAX = 160;
const ID_MAX = 40;
/**
 * A suspect's id in the goal's form: the raiser's seat name and its own count, `codex-3-1`. Nothing
 * looser is taken: "PROVED codex-4 …" in a Room that speaks freely names a seat, not a suspect.
 */
const ID = /^[A-Za-z]+(?:-[A-Za-z]+)*-\d{1,3}-\d{1,4}$/;
const MENTION = /@([A-Za-z0-9][A-Za-z0-9_-]{0,39})/g;
/** The names a line opens with, each with the punctuation that follows it. */
const LEADING_MENTIONS = /^(?:\s*@[A-Za-z0-9][A-Za-z0-9_-]{0,39}[,:;]?\s*)+/;
const WORD = /^(CLAIM|SUSPECT|PROVED|DISMISSED)\b[\s:—–-]*/;
const WHERE = /^(?:repo\/)?([A-Za-z0-9_@.+-]+(?:\/[A-Za-z0-9_@.+\[\]()-]+)*\.[A-Za-z0-9]{1,8}:\d{1,6}(?:-\d{1,6})?)/;
const KIND_OF: Record<string, EventKind> = { CLAIM: "claim", SUSPECT: "suspect", PROVED: "proved", DISMISSED: "dismissed" };

const flat = (text: string, max: number): string => {
  const chars = [...text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim()];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
};
const rest = (text: string): string => text.replace(/^[\s:—–-]+/, "");

/** What free prose seems to be about. Only for a line's colour: it names no suspect. */
function guess(body: string): EventKind {
  const head = body.slice(0, 120);
  if (/\bPROVED\b/.test(head) || /^(?:\S+\s+){0,3}(?:independently\s+)?proved\b/i.test(head)) return "proved";
  if (/\bDISMISSED\b/.test(head) || /^(?:\S+\s+){0,4}dismiss(?:ed|ing)?\b/i.test(head)) return "dismissed";
  if (/^(?:new\s+)?suspect\b(?!s)/i.test(head)) return "suspect";
  if (/\b(?:claims?|claiming|taking|i(?:'|’)ll take|i take)\b/i.test(head)) return "claim";
  return "talk";
}

/** One Room line, read. A speaker's own name at the head of its line ("codex-3 claims …") is dropped: the page already says who spoke. */
export function readEvent(line: { key: string; at: number; who: string | null; text: string }): RoomEvent {
  const whole = flat(line.text, TEXT_MAX);
  const own = line.who ? whole.slice(0, line.who.length + 1).toLowerCase() : "";
  const text = line.who && (own === `${line.who.toLowerCase()} ` || own === `${line.who.toLowerCase()}:`) ? whole.slice(line.who.length + 1).trimStart() : whole;
  const to = [...new Set([...text.matchAll(MENTION)].map((match) => match[1]!))].slice(0, 32);
  const body = text.replace(LEADING_MENTIONS, "");
  const base = { key: line.key, at: Math.max(0, line.at), who: line.who, to, text };
  const word = WORD.exec(body);
  if (!word) return { ...base, kind: guess(body), suspect: null, worded: false };
  const kind = KIND_OF[word[1]!]!;
  if (kind === "claim") return { ...base, kind, suspect: null, worded: true };
  const id = body.slice(word[0].length).split(/[\s,;:—–]+/, 1)[0] ?? "";
  // A word in capitals with no id after it still says what the line is; it just cannot be counted.
  return { ...base, kind, suspect: id.length <= ID_MAX && ID.test(id) ? id : null, worded: true };
}

/** What follows the word and the id in a line that uses the goal's words. */
function after(event: RoomEvent): string {
  const body = event.text.replace(LEADING_MENTIONS, "");
  const word = WORD.exec(body);
  if (!word) return body;
  const tail = body.slice(word[0].length);
  return rest(event.suspect && tail.startsWith(event.suspect) ? tail.slice(event.suspect.length) : tail);
}

/**
 * The swarm's work so far. `roster` is every seat the Room has, so a seat that has said nothing
 * still has its lane; a speaker the roster does not name is added after them.
 */
export function swarmWork(events: readonly RoomEvent[], roster: readonly string[] = []): SwarmWork {
  const seats = new Map<string, SeatWork>(roster.map((name) => [name, { name, area: null, lines: 0, lastAt: null }]));
  const suspects = new Map<string, Suspect>();
  let claims = 0;
  let counted = false;
  for (const event of [...events].sort((left, right) => left.at - right.at)) {
    const worded = event.worded;
    // One word in capitals proves nothing about a Room; a line that takes an area or names a suspect in the goal's form does.
    if (worded && (event.kind === "claim" || event.suspect)) counted = true;
    if (event.who) {
      const seat = seats.get(event.who) ?? { name: event.who, area: null, lines: 0, lastAt: null };
      seat.lines += 1;
      seat.lastAt = event.at;
      if (event.kind === "claim" && worded) {
        seat.area = flat(after(event), AREA_MAX) || seat.area;
        claims += 1;
      }
      seats.set(event.who, seat);
    }
    if (!event.suspect) continue;
    const known = suspects.get(event.suspect);
    if (event.kind === "suspect") {
      // The first line that raises an id is the raising; a later one under the same id is a repeat.
      if (known && known.raisedKey) continue;
      const said = after(event);
      const where = WHERE.exec(said);
      suspects.set(event.suspect, {
        id: event.suspect,
        state: known?.state ?? "open",
        by: event.who,
        at: event.at,
        where: where ? where[1]! : null,
        what: flat(rest(where ? said.slice(where[0].length) : said), WHAT_MAX),
        settledBy: known?.settledBy ?? null,
        settledAt: known?.settledAt ?? null,
        raisedKey: event.key,
        settledKey: known?.settledKey ?? null,
      });
    } else if (event.kind === "proved" || event.kind === "dismissed") {
      const base: Suspect = known ?? { id: event.suspect, state: "open", by: null, at: null, where: null, what: "", settledBy: null, settledAt: null, raisedKey: null, settledKey: null };
      // A proof stands: a suspect once proved is not turned back by a later line that dismisses a duplicate of it.
      if (base.state === "proved") continue;
      suspects.set(event.suspect, { ...base, state: event.kind, settledBy: event.who, settledAt: event.at, settledKey: event.key });
    }
  }
  const all = [...suspects.values()];
  const proved = all.filter((suspect) => suspect.state === "proved").length;
  const dismissed = all.filter((suspect) => suspect.state === "dismissed").length;
  return { seats: [...seats.values()], suspects: all, counts: { claims, suspects: all.length, proved, dismissed, open: all.length - proved - dismissed }, counted };
}

/** A span of seconds as a person reads it on an axis: "45 s", "12 min", "1 h 05". */
export function span(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < 60) return `${whole} s`;
  const minutes = Math.floor(whole / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** Axis marks for a run of `seconds`: a round step that gives at most seven marks, the start left out. */
export function marks(seconds: number): number[] {
  const steps = [60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800];
  const step = steps.find((candidate) => seconds / candidate <= 7) ?? 28800;
  const out: number[] = [];
  for (let at = step; at < seconds; at += step) out.push(at);
  return out;
}
