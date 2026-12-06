"use client";

import { useMemo, useState } from "react";

import { marks, span, type EventKind, type RoomEvent, type Suspect, type SwarmWork } from "@/src/review/room-events";

import "./swarm-score.css";

/**
 * The swarm at work, drawn as a score: one lane for each seat, time from left to right, and each
 * Room line a mark on its speaker's lane, shaped by what it does (takes an area, raises a suspect,
 * proves one, dismisses one, or only talks). A suspect is tied to the line that settled it by a
 * curve from its raiser's lane to the lane of the seat that proved or dismissed it, so the handing
 * of work from builders to the red team is the picture.
 *
 * It draws what it is given and reads nothing itself: the working page gives it the live Room, and
 * the finished review gives it the run's trace. The marks are buttons, so the picture can be walked
 * with a keyboard; the line a mark stands for is read out under the lanes.
 */

const KIND_WORD: Record<EventKind, string> = { claim: "took an area", suspect: "raised a suspect", proved: "proved a suspect", dismissed: "dismissed a suspect", talk: "said" };
/** Above this many seats a lane has no room for its area, and the marks shrink. */
const DENSE_ABOVE = 24;
const SUSPECTS_SHOWN = 60;
const FEED_SHOWN = 12;

export type SeatLive = { presence: "online" | "away" | "offline"; replying: boolean };

export function SwarmScore({ events, work, seconds, live, roles, now, partial }: Readonly<{
  events: readonly RoomEvent[];
  work: SwarmWork;
  /** How long the axis is: the run so far, or the whole of a finished run. */
  seconds: number;
  /** Each seat as the Room has it now; absent for a finished run. */
  live?: Readonly<Record<string, SeatLive>>;
  /** Each seat's part, where it is known. */
  roles?: Readonly<Record<string, string>>;
  /** True while the swarm works: the right edge of the axis is this moment. */
  now: boolean;
  /** Set when the lines given are not the whole Room: how many of how many, and the stretch left out. */
  partial?: Readonly<{ kept: number; said: number; gap: { from: number; to: number } | null }>;
}>) {
  const [focus, setFocus] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const length = Math.max(120, seconds);
  const lanes = work.seats;
  const laneOf = useMemo(() => new Map(lanes.map((seat, index) => [seat.name, index])), [lanes]);
  const byKey = useMemo(() => new Map(events.map((event) => [event.key, event])), [events]);
  const placed = useMemo(() => events.filter((event) => event.who !== null && laneOf.has(event.who)), [events, laneOf]);
  const latest = events.length ? events[events.length - 1]! : null;
  const shown = (focus ? byKey.get(focus) : null) ?? latest;
  const x = (at: number) => Math.min(100, Math.max(0, (at / length) * 100));
  const dense = lanes.length > DENSE_ABOVE;

  const links = work.suspects.flatMap((suspect) => {
    const from = suspect.raisedKey ? byKey.get(suspect.raisedKey) : null;
    const to = suspect.settledKey ? byKey.get(suspect.settledKey) : null;
    const a = from?.who ? laneOf.get(from.who) : undefined;
    const b = to?.who ? laneOf.get(to.who) : undefined;
    if (!from || !to || a === undefined || b === undefined) return [];
    return [{ id: suspect.id, state: suspect.state, x1: x(from.at) * 10, y1: a * 10 + 5, x2: x(to.at) * 10, y2: b * 10 + 5 }];
  });
  // The line under the pointer, or the latest one: whom it addressed, as a stem across their lanes.
  const stem = (() => {
    if (!shown?.who) return null;
    const own = laneOf.get(shown.who);
    const others = shown.to.map((name) => laneOf.get(name)).filter((lane): lane is number => lane !== undefined);
    if (own === undefined || !others.length) return null;
    return { x: x(shown.at) * 10, own, others, top: Math.min(own, ...others), bottom: Math.max(own, ...others) };
  })();

  const ordered = [...work.suspects].sort((left, right) => (left.state === "open" ? 0 : 1) - (right.state === "open" ? 0 : 1) || (right.settledAt ?? right.at ?? 0) - (left.settledAt ?? left.at ?? 0));
  const pickedSuspect = picked ? work.suspects.find((suspect) => suspect.id === picked) ?? null : null;
  const marked = (event: RoomEvent) => pickedSuspect !== null && (event.key === pickedSuspect.raisedKey || event.key === pickedSuspect.settledKey);

  return (
    <div className={`sc${dense ? " dense" : ""}${picked ? " picking" : ""}`}>
      <div className="sc-main">
        <div className="sc-score" role="group" aria-label="The swarm at work: one lane for each agent, time from left to right">
          <div className="sc-axis" aria-hidden="true">
            <span />
            <div>
              {/* A mark too near the right edge would sit under "now". */}
              {marks(length).filter((at) => !now || x(at) < 92).map((at) => <i key={at} style={{ left: `${x(at)}%` }}>{span(at)}</i>)}
              {now ? <i className="now" style={{ left: "100%" }}>now</i> : null}
            </div>
          </div>
          <div className="sc-lanes">
            <svg className="sc-links" viewBox={`0 0 1000 ${Math.max(1, lanes.length) * 10}`} preserveAspectRatio="none" aria-hidden="true">
              {partial?.gap ? <rect className="gap" x={x(partial.gap.from) * 10} width={Math.max(0, x(partial.gap.to) - x(partial.gap.from)) * 10} y={0} height={lanes.length * 10} /> : null}
              {marks(length).map((at) => <line key={at} className="grid" x1={x(at) * 10} x2={x(at) * 10} y1={0} y2={lanes.length * 10} />)}
              {links.map((link) => {
                const middle = (link.x1 + link.x2) / 2;
                return <path key={link.id} className={`${link.state}${picked === link.id ? " on" : ""}`} d={`M ${link.x1} ${link.y1} C ${middle} ${link.y1}, ${middle} ${link.y2}, ${link.x2} ${link.y2}`} />;
              })}
              {stem ? (
                <g className="stem">
                  <line x1={stem.x} x2={stem.x} y1={stem.top * 10 + 5} y2={stem.bottom * 10 + 5} />
                  {stem.others.map((lane) => <line key={lane} x1={stem.x - 6} x2={stem.x + 6} y1={lane * 10 + 5} y2={lane * 10 + 5} />)}
                </g>
              ) : null}
            </svg>
            {lanes.map((seat) => {
              const state = live?.[seat.name];
              const busy = Boolean(state?.replying);
              return (
                <div className={`sc-lane${busy ? " busy" : ""}${state && state.presence === "offline" ? " off" : ""}`} key={seat.name}>
                  <div className="sc-seat" title={seat.area ?? undefined}>
                    <b>{seat.name}</b>
                    {roles?.[seat.name] === "red" ? <em>red team</em> : null}
                    {seat.area && !dense ? <span>{seat.area}</span> : null}
                  </div>
                  <div className="sc-track">
                    {placed.filter((event) => event.who === seat.name).map((event) => (
                      <button
                        key={event.key}
                        type="button"
                        className={`sc-mark ${event.kind}${event.key === shown?.key ? " shown" : ""}${marked(event) ? " on" : ""}`}
                        style={{ left: `${x(event.at)}%` }}
                        aria-label={`${seat.name}, ${span(event.at)}: ${KIND_WORD[event.kind]}. ${event.text}`}
                        onMouseEnter={() => setFocus(event.key)}
                        onFocus={() => setFocus(event.key)}
                        onMouseLeave={() => setFocus(null)}
                        onBlur={() => setFocus(null)}
                        onClick={() => setPicked(event.suspect && event.suspect !== picked ? event.suspect : null)}
                      />
                    ))}
                    {busy && now ? <i className="sc-head" aria-hidden="true" /> : null}
                  </div>
                </div>
              );
            })}
            {lanes.length ? null : <p className="sc-empty">The agents appear here as they sit down in the Room.</p>}
          </div>
          <p className="sc-caption" aria-live="off">
            {shown ? <><b>{shown.who ?? "owner"}</b><i>{span(shown.at)}</i><span>{shown.text}</span></> : <span>The Room&rsquo;s lines appear here as the agents talk.</span>}
          </p>
        </div>
        <div className="sc-side">
          {partial ? <p className="sc-quiet sc-partial">The run&rsquo;s record keeps the first and last lines of its Room: {partial.kept} of {partial.said}.{partial.gap ? " The shaded stretch is what it left out." : ""} What is counted here is those lines only; the review&rsquo;s own counts are above.</p> : null}
          {work.counted ? (
            <>
              <dl className="sc-counts" aria-label="The review so far">
                <div className="claim"><dt>areas taken</dt><dd>{work.counts.claims}</dd></div>
                <div className="suspect"><dt>suspects raised</dt><dd>{work.counts.suspects}</dd></div>
                <div className="proved"><dt>proved</dt><dd>{work.counts.proved}</dd></div>
                <div className="dismissed"><dt>dismissed</dt><dd>{work.counts.dismissed}</dd></div>
                <div className="open"><dt>waiting for a proof</dt><dd>{work.counts.open}</dd></div>
              </dl>
              {ordered.length ? (
                <ul className="sc-suspects" aria-label="Suspects">
                  {ordered.slice(0, SUSPECTS_SHOWN).map((suspect) => <SuspectRow key={suspect.id} suspect={suspect} picked={picked === suspect.id} onPick={() => setPicked(picked === suspect.id ? null : suspect.id)} />)}
                </ul>
              ) : <p className="sc-quiet">No suspect yet. Builders are reading.</p>}
            </>
          ) : (
            <p className="sc-quiet">Counts appear when the agents start their lines with CLAIM, SUSPECT, PROVED or DISMISSED, as a review&rsquo;s goal now asks. This Room speaks freely, so its lines are drawn but not counted.</p>
          )}
        </div>
      </div>
      <div className="sc-feed" aria-live="polite" aria-label="The swarm's Room, latest lines">
        {events.slice(-FEED_SHOWN).map((event) => (
          <div key={event.key} className={event.kind}>
            <i>{span(event.at)}</i><b>{event.who ?? "owner"}</b><span>{event.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SuspectRow({ suspect, picked, onPick }: Readonly<{ suspect: Suspect; picked: boolean; onPick: () => void }>) {
  const settled = suspect.state === "proved" ? `proved by ${suspect.settledBy ?? "the red team"}` : suspect.state === "dismissed" ? `dismissed by ${suspect.settledBy ?? "the red team"}` : "waiting for a proof";
  return (
    <li>
      <button type="button" className={`sc-suspect ${suspect.state}`} aria-pressed={picked} onClick={onPick}>
        <i aria-hidden="true" />
        <span>
          <b>{suspect.where ?? suspect.id}</b>
          {suspect.what ? <span>{suspect.what}</span> : null}
          <small>{suspect.by ? `${suspect.by} · ` : ""}{settled}</small>
        </span>
      </button>
    </li>
  );
}
