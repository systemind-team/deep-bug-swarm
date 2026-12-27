"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FINDINGS_FILE, knownIn, parseFindings, REPORT_FILE, type Finding, type ReviewFindings } from "@/src/review/findings";
import { fixKey } from "@/src/review/fix-key";
import { FIX_NOTE_FILE, FIX_PATCH_FILE, FIX_PULL_FILE, fixGoal, fixTitle } from "@/src/review/goal";
import { parseRepo } from "@/src/review/repo";
import { readEvent, swarmWork } from "@/src/review/room-events";
import { download, ended, fixConfig, onSharedNet, planFor, readFile, readRun, readTrace, startRun, stopRun, type TraceRead } from "@/src/swarm/api";
import type { GoalRunView } from "@/src/swarm/contracts";
import { dollars, tokenCount } from "@/src/swarm/cost-format";
import { forgetReview, recentOf } from "@/src/swarm/recent";
import { refused, STARTING_GRACE_MS, startingOf } from "@/src/swarm/starting";

import { Diff, Proof, Source } from "./code";
import { Cost, CostRow } from "./cost";
import { SignIn, useWho } from "./sign-in";
import { keepPending } from "./start";
import { SwarmMap } from "./swarm-map";
import { SwarmScore } from "./swarm-score";

const POLL_MS = 5000;
/** A fix that ended without passing may be tried again this many times; each try is its own run. */
const FIX_TRIES = 4;
const ENDED_BY: Record<string, string> = {
  time: "it reached its time limit",
  budget: "it used its token budget",
  idle: "the swarm went quiet",
  count: "it reached its message limit",
  owner: "it was stopped",
  worker: "the machine running it stopped answering",
  judge_rounds: "the judge had read it too many times",
  error: "something went wrong on SharedNet's side",
};

/** `words` is the pull request the fix's swarm wrote (`pull-request.md`), where it wrote one. */
type Fix = { attempt: number; key: string; run: GoalRunView | null; patch: string | null; note: string | null; words: string | null };
/** `upstream`: the fix passed with no patch, because the bug was already fixed on the default branch (its note says by which commit). */
type FixStatus = "open" | "queued" | "fixing" | "ready" | "upstream" | "failed";

const fixStatus = (fix: Fix | undefined, queued: boolean): FixStatus => {
  if (fix?.run && !ended(fix.run)) return "fixing";
  if (fix?.run?.status === "passed") return fix.run.files?.some((file) => file.name === FIX_PATCH_FILE) === false ? "upstream" : "ready";
  if (queued) return "queued";
  return fix?.run ? "failed" : "open";
};
const STATUS_LABEL: Record<FixStatus, string> = { open: "Open", queued: "Queued", fixing: "Fixing", ready: "Fix ready", upstream: "Fixed upstream", failed: "Fix did not pass" };
const STATUS_CLASS: Record<FixStatus, string> = { open: "open", queued: "open", fixing: "fixing", ready: "ready", upstream: "ready", failed: "open" };

/** One review: its swarm at work, then what the swarm proved, then each fix. */
export function ReviewRun({ requestKey }: Readonly<{ requestKey: string }>) {
  const who = useWho();
  const key = who === undefined ? undefined : who ? "held" : null;
  const [run, setRun] = useState<GoalRunView | null>(null);
  const [problem, setProblem] = useState<"refused" | "missing" | "lost" | null>(null);
  const [delivered, setDelivered] = useState<{ review: ReviewFindings | null; error: string | null } | null>(null);

  const router = useRouter();
  // The start this page was opened on, if the start page sent it a moment ago and has not been
  // answered yet (`src/swarm/starting.ts`). Until it is, the review is drawn as on its way.
  const [starting] = useState(() => startingOf(requestKey));
  const unanswered = useRef(starting !== null);
  const [sending, setSending] = useState(() => starting !== null || justStarted(requestKey));

  useEffect(() => {
    if (!starting) return undefined;
    let live = true;
    void starting.then((answer) => {
      unanswered.current = false;
      if (!live) return;
      if (answer.ok) {
        keepPending(null);
        setRun(answer.value);
        setProblem(null);
        setSending(false);
        return;
      }
      // Refused after all: the review is taken back, and the start page says why.
      forgetReview(requestKey);
      refused(answer.refusal);
      router.replace("/");
    });
    return () => { live = false; };
  }, [starting, requestKey, router]);

  const look = useCallback(async () => {
    const answer = await readRun(requestKey);
    if (answer.ok) {
      setRun(answer.value);
      setProblem(null);
      setSending(false);
      return;
    }
    // Not found while its start is on its way is not yet "no such review".
    if (answer.refusal.status === 404 && (unanswered.current || justStarted(requestKey))) return;
    setSending(false);
    setProblem(answer.refusal.status === 401 ? "refused" : answer.refusal.status === 404 ? "missing" : "lost");
  }, [requestKey]);

  const over = run ? ended(run) : false;
  useEffect(() => {
    if (key) void look();
  }, [key, look]);
  useEffect(() => {
    if (!key || over || problem === "refused" || problem === "missing") return undefined;
    const timer = window.setInterval(() => void look(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [key, over, problem, look]);

  const hasFindings = Boolean(run?.files?.some((file) => file.name === FINDINGS_FILE));
  useEffect(() => {
    if (!over) return;
    if (!hasFindings) return setDelivered({ review: null, error: null });
    let live = true;
    void readFile(requestKey, FINDINGS_FILE).then((text) => {
      if (!live) return;
      if (text === null) return setDelivered({ review: null, error: "The findings could not be read. Reload to try again." });
      const parsed = parseFindings(text);
      setDelivered(parsed.ok ? { review: parsed.review, error: null } : { review: null, error: parsed.error });
    });
    return () => { live = false; };
  }, [over, hasFindings, requestKey]);

  if (key === undefined) return <main className="rv-empty"><p className="rv-wait">Opening the review…</p></main>;
  if (!key || problem === "refused") {
    return (
      <main className="rv-empty">
        <h1>{who?.by === "key" ? "SharedNet did not accept this key." : "Sign in to open this review."}</h1>
        <p className="rv-note">A review belongs to the SharedNet account that started it, and opens for that account only.</p>
        <div style={{ width: "100%", maxWidth: 620 }}><SignIn next={`/r/${requestKey}`} why={who?.by === "key" ? "Sign in with SharedNet, or give the key of the account that started this review." : "Sign in with the SharedNet account that started it."} /></div>
      </main>
    );
  }
  if (problem === "missing") {
    return (
      <main className="rv-empty">
        <h1>This account has no review at this address.</h1>
        <p className="rv-note">A review opens only for the account that started it.</p>
        <Link className="btn ghost" href="/">Start a review</Link>
      </main>
    );
  }
  if (!run && sending && !problem) return <Working requestKey={requestKey} run={{ request_key: requestKey, status: "queued", seats: recentOf(requestKey)?.size ?? 0, rounds: 0 }} onStopped={setRun} sending />;
  if (!run) return <main className="rv-empty"><p className="rv-wait">{problem === "lost" ? "SharedNet could not be reached. Trying again…" : "Opening the review…"}</p></main>;
  if (!over) return <Working requestKey={requestKey} run={run} onStopped={setRun} />;
  if (!delivered) return <main className="rv-empty"><p className="rv-wait">Reading the findings…</p></main>;
  if (!delivered.review) return <Unreadable requestKey={requestKey} run={run} error={delivered.error} />;
  return <Findings requestKey={requestKey} run={run} review={delivered.review} />;
}

/** Whether this browser started this review a moment ago: its start may not have landed yet. */
const justStarted = (requestKey: string): boolean => {
  const at = Date.parse(recentOf(requestKey)?.at ?? "");
  return Number.isFinite(at) && Date.now() - at < STARTING_GRACE_MS;
};

const slugOf = (requestKey: string, repository?: string): string => {
  const repo = repository ? parseRepo(repository) : null;
  return repo ? `${repo.owner}/${repo.name}` : recentOf(requestKey)?.repo ?? "Review";
};

/**
 * A review while its swarm works. The swarm's Room is read live only on SharedNet, by a signed-in
 * person: an API key does not open it. Here the page shows what the run itself says, and links to
 * the same review on SharedNet for the Room.
 */
function Working({ requestKey, run, onStopped, sending = false }: Readonly<{ requestKey: string; run: GoalRunView; onStopped: (run: GoalRunView) => void; /** Its start is sent and not answered yet: nothing to watch or stop. */ sending?: boolean }>) {
  const [stopping, setStopping] = useState(false);
  const [since] = useState(() => Date.now());
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function stop() {
    setStopping(true);
    const answer = await stopRun(requestKey);
    if (answer.ok) onStopped(answer.value);
    setStopping(false);
  }

  const watched = Math.max(0, Math.round((clock - since) / 1000));
  const phase = sending ? "Sending the review to SharedNet"
    : run.status === "queued" ? "Waiting for a machine"
    : run.status === "starting" ? "Starting the swarm"
    : run.rounds ? "The judge sent it back; the swarm is at work again"
    : "The swarm is reading the code, raising suspects and proving them";
  return (
    <main className="rv working">
      <div>
        <div className="rv-bar">
          <div className="rv-repo"><h1>{slugOf(requestKey)}</h1><span className="pill">{sending ? "starting" : run.status}</span></div>
          {sending ? null : (
            <div className="rv-actions">
              <a className="btn ghost small" href={onSharedNet(requestKey)} target="_blank" rel="noreferrer">Watch the Room on SharedNet</a>
              <button className="btn ghost small" type="button" disabled={stopping} onClick={() => void stop()}>{stopping ? "Stopping…" : "Stop"}</button>
            </div>
          )}
        </div>
        <div className="rv-stats">
          <p className="rv-wait" style={{ margin: 0 }}>{phase}</p>
          <div className="funnel">
            <span><b>{run.seats}</b> agents</span>
            <i>·</i><span><b>{run.rounds}</b> {run.rounds === 1 ? "judge round" : "judge rounds"}</span>
            <i>·</i><span>this page has watched for <b>{Math.floor(watched / 60)}:{String(watched % 60).padStart(2, "0")}</b></span>
          </div>
        </div>
      </div>
      <div className="rv-verdict" style={{ padding: "22px 24px" }}>
        {run.checks?.length ? (
          <ul className="rv-checks" aria-label="The judge's latest verdict">
            {run.checks.map((check) => (
              <li key={check.criterion} className={check.met ? "met" : undefined}>
                <span>{check.criterion}{!check.met && check.missing ? <small>{check.missing}</small> : null}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rv-note">Agents divide the codebase and raise suspects. The red team tries to make each one fail in a test. Only what fails becomes a finding. You can close this page: the review keeps running, and this address shows it when it is done. Every line the agents say is in the Room, which opens on <a href={onSharedNet(requestKey)} target="_blank" rel="noreferrer">SharedNet</a> when you are signed in there with the same account.</p>
        )}
      </div>
      {run.status === "working" ? (
        <div className="rv-working-floor">
          <SwarmMap agents={run.seats} tallies={false} />
          <p className="rv-note" style={{ marginTop: 14 }}>A picture of {run.seats} agents at work, not this review&rsquo;s own lines: those are in its Room.</p>
        </div>
      ) : null}
    </main>
  );
}

function Files({ owner, files }: Readonly<{ owner: string; files: ReadonlyArray<{ name: string }> }>) {
  return <>{files.map((file) => <button key={file.name} className="btn ghost small" type="button" onClick={() => void download(owner, file.name)}>{file.name}</button>)}</>;
}

function Unreadable({ requestKey, run, error }: Readonly<{ requestKey: string; run: GoalRunView; error: string | null }>) {
  const why = run.status === "passed" ? null : ENDED_BY[run.ended ?? ""] ?? "it ended early";
  return (
    <main className="rv-empty">
      <h1>{run.files?.length ? "This review ended without findings this page can read." : "This review ended before it delivered anything."}</h1>
      {why ? <p className="rv-note">The swarm stopped because {why}.</p> : null}
      {error ? <p className="rv-note bad">{error}</p> : null}
      {run.files?.length ? <div className="rv-files"><Files owner={requestKey} files={run.files} /></div> : null}
      <Link className="btn ghost" href="/">Start another review</Link>
    </main>
  );
}

function Findings({ requestKey, run, review }: Readonly<{ requestKey: string; run: GoalRunView; review: ReviewFindings }>) {
  const { findings } = review;
  const [selected, setSelected] = useState<string | null>(findings[0]?.id ?? null);
  const [fixes, setFixes] = useState<Record<string, Fix>>({});
  const [queue, setQueue] = useState<string[]>([]);
  const [starting, setStarting] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // How the swarm worked, from the run's trace: asked for when the reader opens it. `undefined` is not asked yet, `null` is none to show.
  const [replay, setReplay] = useState<{ open: boolean; trace: TraceRead | null | undefined }>({ open: false, trace: undefined });
  const fixesRef = useRef(fixes);
  fixesRef.current = fixes;
  const slug = slugOf(requestKey, review.repository);
  const repo = useMemo(() => parseRepo(slug), [slug]);

  async function showReplay() {
    if (replay.open) return setReplay({ ...replay, open: false });
    setReplay({ ...replay, open: true });
    if (replay.trace === undefined) setReplay({ open: true, trace: await readTrace(requestKey) });
  }

  const settle = useCallback(async (fix: Fix): Promise<Fix> => {
    if (fix.run?.status !== "passed" || fix.patch !== null) return fix;
    const wrote = fix.run.files?.some((file) => file.name === FIX_PULL_FILE) ?? false;
    const [patch, fixNote, words] = await Promise.all([readFile(fix.key, FIX_PATCH_FILE), readFile(fix.key, FIX_NOTE_FILE), wrote ? readFile(fix.key, FIX_PULL_FILE) : null]);
    return { ...fix, patch: patch ?? "", note: fixNote, words };
  }, []);

  // Which fixes exist is asked of SharedNet, never remembered: each finding's fix has a key derived from the review's.
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const finding of findings) {
        let found: Fix | null = null;
        for (let attempt = 0; attempt < FIX_TRIES; attempt += 1) {
          const key = await fixKey(requestKey, finding.id, attempt);
          const answer = await readRun(key);
          if (!answer.ok) break;
          found = { attempt, key, run: answer.value, patch: null, note: null, words: null };
          if (answer.value.status !== "failed" && answer.value.status !== "cancelled") break;
        }
        if (!live) return;
        if (found) {
          const settled = await settle(found);
          if (!live) return;
          setFixes((held) => ({ ...held, [finding.id]: settled }));
        }
      }
    })();
    return () => { live = false; };
  }, [findings, requestKey, settle]);

  const active = Object.entries(fixes).find(([, fix]) => fix.run && !ended(fix.run));
  const activeId = active?.[0] ?? null;
  useEffect(() => {
    if (!activeId) return undefined;
    const timer = window.setInterval(() => {
      const fix = fixesRef.current[activeId];
      if (!fix?.run || ended(fix.run)) return;
      void readRun(fix.key).then(async (answer) => {
        if (!answer.ok) return;
        const next = await settle({ ...fix, run: answer.value });
        setFixes((held) => ({ ...held, [activeId]: next }));
      });
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [activeId, settle]);

  const start = useCallback(async (finding: Finding) => {
    if (!repo) return;
    setStarting(finding.id);
    setNote(null);
    try {
      const held = fixesRef.current[finding.id];
      const attempt = held?.run ? held.attempt + 1 : 0;
      if (attempt >= FIX_TRIES) return setNote(`${finding.id} was tried ${FIX_TRIES} times and did not pass. Its notes say why.`);
      const goal = fixGoal({ repo, commit: review.commit, finding });
      // A fix runs on the agents its review ran on, where this browser knows which those were.
      const plan = await planFor(goal, 16, recentOf(requestKey)?.hosted);
      // A start that is refused would be refused for the next finding too: the queue stops with it.
      const refuse = (message: string) => { setQueue([]); setNote(message); };
      if (!plan.ok) return refuse(plan.refusal.message);
      const key = await fixKey(requestKey, finding.id, attempt);
      const answer = await startRun({ goal, title: fixTitle(repo, finding), request_key: key, output_language: "en", config: fixConfig(plan.value.config), continue_from: requestKey });
      if (!answer.ok) return refuse(answer.refusal.message);
      setFixes((all) => ({ ...all, [finding.id]: { attempt, key, run: answer.value, patch: null, note: null, words: null } }));
    } finally {
      setStarting(null);
    }
  }, [repo, review.commit, requestKey]);

  // One at a time: the next queued fix starts only when no fix is running.
  useEffect(() => {
    if (!queue.length || activeId || starting) return;
    const [next, ...rest] = queue;
    const finding = findings.find((item) => item.id === next);
    setQueue(rest);
    const now = finding ? fixStatus(fixesRef.current[finding.id], false) : null;
    if (finding && now !== "ready" && now !== "upstream") void start(finding);
  }, [queue, activeId, starting, findings, start]);

  const statusOf = (finding: Finding) => fixStatus(fixes[finding.id], queue.includes(finding.id));
  const fixed = findings.filter((finding) => statusOf(finding) === "ready" || statusOf(finding) === "upstream").length;
  const open = findings.filter((finding) => statusOf(finding) === "open" || statusOf(finding) === "failed");
  const busy = Boolean(activeId || starting || queue.length);
  const current = findings.find((finding) => finding.id === selected) ?? null;
  const unjudged = run.status !== "passed";

  function say(text: string) {
    setToast(text);
    window.setTimeout(() => setToast(null), 1800);
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      say("Patch copied");
    } catch {
      say("The browser blocked the copy. Use Download.");
    }
  }

  return (
    <main className="rv">
      <div>
        <div className="rv-bar">
          <div className="rv-repo">
            <h1>{slug}</h1>
            <span className="mono">{review.commit.slice(0, 7)}</span>
            {unjudged ? <span className="pill sample">ended early: not checked by the judge</span> : null}
          </div>
          <div className="rv-actions">
            {findings.length ? <span style={{ fontSize: 13.5, color: "var(--soft)" }}>{fixed} of {findings.length} fixed</span> : null}
            {findings.length ? (
              <button className={`btn ${open.length && !busy ? "primary" : "ghost"} small`} type="button" disabled={!open.length || busy || !repo} onClick={() => setQueue(open.map((finding) => finding.id))}>
                {busy ? "Fixing, one at a time…" : "Fix all, one at a time"}
              </button>
            ) : null}
          </div>
        </div>
        <div className="rv-stats">
          <div className="stat"><b>{run.seats}</b><span>agents</span></div>
          <div className="stat"><b>{findings.length}</b><span>{findings.length === 1 ? "proved bug" : "proved bugs"}</span></div>
          {/* What the review used: the models' tokens at list prices. A fix is its own run. */}
          {run.cost && run.cost.usd > 0 ? <div className="stat" title={`${tokenCount(run.cost.tokens.input)} read, ${tokenCount(run.cost.tokens.cached)} from cache, ${tokenCount(run.cost.tokens.output)} written · list prices as of ${run.cost.prices_as_of}`}><b>{dollars(run.cost.usd)}</b><span>in tokens, at list prices</span></div> : null}
          <div className="funnel">
            {review.suspected !== null ? <><span><b>{review.suspected}</b> suspected</span><i>→</i></> : null}
            <span><b>{findings.length}</b> proved</span>
            {review.dismissed !== null ? <><i>·</i><span><b>{review.dismissed}</b> dismissed by the red team</span></> : null}
            {review.open ? <><i>·</i><span><b>{review.open}</b> {review.open === 1 ? "suspect" : "suspects"} still open</span></> : null}
            {run.files?.some((file) => file.name === REPORT_FILE) ? <button className="rv-link rv-plain" type="button" onClick={() => void download(requestKey, REPORT_FILE)}>report.md</button> : null}
            <button className="rv-link rv-plain" type="button" aria-expanded={replay.open} onClick={() => void showReplay()}>{replay.open ? "Hide how the swarm worked" : "How the swarm worked"}</button>
          </div>
        </div>
      </div>
      {replay.open ? <Replay trace={replay.trace} /> : null}
      {note ? <p className="rv-note bad" role="alert" style={{ padding: "12px 24px" }}>{note}</p> : null}
      {findings.length === 0 ? (
        <div className="rv-empty">
          <h1>No proved bugs.</h1>
          <p className="rv-note">The swarm raised {review.suspected ?? "its"} suspects and could not make any of them fail in a test. The report says which parts of the repository it read{review.open ? ", and what is missing to settle the suspects still open" : ""}.</p>
        </div>
      ) : (
        <div className="rv-main">
          <div className="rv-list" role="list">
            {findings.map((finding) => {
              const status = statusOf(finding);
              return (
                <button key={finding.id} className="rv-item" role="listitem" type="button" aria-current={finding.id === selected} onClick={() => setSelected(finding.id)}>
                  <i className={`sev-${finding.severity}`} />
                  <span>
                    <span className="top"><span>{finding.id} · {finding.category}</span><span className={`st ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span></span>
                    <b>{finding.title}</b>
                    <CostRow cost={finding.cost} />
                    <span className="loc">{finding.file}:{finding.line}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {current ? (
            <Detail
              key={current.id}
              finding={current}
              status={statusOf(current)}
              fix={fixes[current.id]}
              commit={review.commit}
              busy={busy || !repo}
              review={requestKey}
              slug={slug}
              onFix={() => void start(current)}
              onCopy={(text) => void copy(text)}
              onStop={() => { const fix = fixes[current.id]; if (fix) void stopRun(fix.key).then((answer) => { if (answer.ok) setFixes((held) => ({ ...held, [current.id]: { ...fix, run: answer.value } })); }); }}
            />
          ) : null}
        </div>
      )}
      {toast ? <div className="toast" role="status">{toast}</div> : null}
    </main>
  );
}

/** A finished review's Room as the score, from the run's trace, with each seat's part. */
function Replay({ trace }: Readonly<{ trace: TraceRead | null | undefined }>) {
  const drawn = useMemo(() => {
    if (!trace) return null;
    const seats = trace.team.map((seat) => seat.name);
    const events = trace.lines.map((line, index) => readEvent({ key: `t${index}`, at: line.t, who: seats.includes(line.seat) ? line.seat : null, text: line.text }));
    const last = events.reduce((most, event) => Math.max(most, event.at), 0);
    return { events, work: swarmWork(events, seats), seconds: Math.max(trace.seconds, last), roles: Object.fromEntries(trace.team.map((seat) => [seat.name, seat.role])) };
  }, [trace]);
  if (trace === undefined) return <p className="rv-wait" style={{ padding: "18px 24px" }}>Reading the run…</p>;
  if (!drawn || !drawn.events.length) return <p className="rv-note" style={{ padding: "18px 24px" }}>This run kept no record of its Room to draw.</p>;
  return <div className="rv-replay"><SwarmScore events={drawn.events} work={drawn.work} seconds={drawn.seconds} roles={drawn.roles} now={false} partial={trace && trace.said > trace.lines.length ? { kept: trace.lines.length, said: trace.said, gap: trace.gap } : undefined} /></div>;
}

function Detail({ finding, status, fix, commit, busy, review, slug, onFix, onCopy, onStop }: Readonly<{
  finding: Finding;
  status: FixStatus;
  fix: Fix | undefined;
  commit: string;
  busy: boolean;
  /** The review's request key: the same review opens on SharedNet, where a passed fix can be sent as a pull request. */
  review: string;
  /** The reviewed repository, `owner/name`: a known report is linked only when it is on this repository. */
  slug: string;
  onFix: () => void;
  onCopy: (text: string) => void;
  onStop: () => void;
}>) {
  const severity = finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1);
  const reported = knownIn(finding.known, slug);
  const failedWhy = !fix?.run || status !== "failed" ? null
    : fix.run.reason === "continue_source_missing" ? "the review's files are no longer on the machine that ran it, so a fix cannot start from them"
    : fix.run.reason === "hosted_unavailable" ? "SharedNet's agents were not available for it"
    : ENDED_BY[fix.run.ended ?? ""] ?? "its patch did not pass the checks";
  return (
    <div className="rv-detail">
      <div className="meta">
        <span className="sevtag"><i className={`sev-${finding.severity}`} />{severity}</span>
        <span>{finding.category}</span>
        <span className="mono">{finding.id}</span>
        <span className="pill">Proved by a failing test</span>
        {finding.foundBy ? <span className="mono">found by {finding.foundBy}{finding.provedBy ? `, proved by ${finding.provedBy}` : ""}</span> : null}
      </div>
      <h2>{finding.title}</h2>
      {finding.cost ? <Cost cost={finding.cost} /> : null}
      <p className="why">{finding.summary}</p>
      {reported.length ? <p className="rv-note">Already reported on GitHub: {reported.map((item, index) => <Fragment key={item.href}>{index ? ", " : null}<a href={item.href} target="_blank" rel="noopener noreferrer">#{item.number}</a></Fragment>)}</p> : null}
      {finding.impact ? (
        <dl className="rv-impact" aria-label="Why it matters">
          <div><dt>Bugs like this</dt><dd>{finding.impact.usually}</dd></div>
          <div><dt>In this codebase</dt><dd>{finding.impact.here}</dd></div>
        </dl>
      ) : null}

      <div className="rv-sec">
        <h3>{finding.file}:{finding.line}</h3>
        <Source start={finding.excerpt.start} lines={finding.excerpt.lines} hit={finding.line} />
      </div>

      <div className="rv-sec">
        <h3>Proof</h3>
        <Proof command={finding.proof.command} output={finding.proof.output} />
        <details style={{ marginTop: 10 }}>
          <summary className="rv-note" style={{ cursor: "pointer" }}>The test that fails</summary>
          <div style={{ marginTop: 10 }}><Diff text={finding.proof.patch} /></div>
        </details>
      </div>

      {status === "upstream" && fix ? (
        <div className="rv-sec">
          <h3>Already fixed upstream</h3>
          <p className="rv-note">The proof passes on the latest commit of the default branch, so there is nothing to send.</p>
          {fix.note ? <pre className="rv-pre" style={{ marginTop: 10 }}>{fix.note}</pre> : null}
        </div>
      ) : null}

      {status === "ready" && fix ? (
        <div className="rv-sec">
          <h3>Fix <span className="pill" style={{ color: "var(--ok)", borderColor: "color-mix(in srgb, var(--ok) 40%, transparent)" }}>passed the judge after the red team</span></h3>
          {fix.patch ? <Diff text={fix.patch} /> : fix.patch === null ? <p className="rv-wait">Reading the patch…</p> : <p className="rv-note bad">The patch could not be read here. Download it instead.</p>}
          {fix.words ? (
            <details style={{ marginTop: 10 }}>
              <summary className="rv-note" style={{ cursor: "pointer" }}>The pull request, as the swarm wrote it for this repository</summary>
              <pre className="rv-pre" style={{ marginTop: 10 }}>{fix.words}</pre>
            </details>
          ) : null}
          {fix.note ? (
            <details style={{ marginTop: 10 }}>
              <summary className="rv-note" style={{ cursor: "pointer" }}>What changed, and the test runs</summary>
              <pre className="rv-pre" style={{ marginTop: 10 }}>{fix.note}</pre>
            </details>
          ) : null}
        </div>
      ) : null}

      {status === "fixing" && fix?.run?.checks?.length ? (
        <ul className="rv-checks" aria-label="The judge's latest verdict on the fix">
          {fix.run.checks.map((check) => <li key={check.criterion} className={check.met ? "met" : undefined}><span>{check.criterion}{!check.met && check.missing ? <small>{check.missing}</small> : null}</span></li>)}
        </ul>
      ) : null}

      <div className="fixbar">
        {status === "open" ? (
          <>
            <button className="btn primary" type="button" disabled={busy} onClick={onFix}>Fix this</button>
            <span className="rv-note">Four agents write the patch and run the tests; one of them is there to break it.</span>
          </>
        ) : null}
        {status === "queued" ? <span className="rv-wait">Queued: it starts when the fix before it ends.</span> : null}
        {status === "fixing" ? <><span className="rv-wait">Writing the patch and running the tests</span><button className="btn ghost small" type="button" onClick={onStop}>Stop</button></> : null}
        {status === "failed" ? <><span className="rv-note bad">The fix did not pass: {failedWhy}.</span><button className="btn ghost" type="button" disabled={busy} onClick={onFix}>Try again</button>{fix?.run?.files ? <Files owner={fix.key} files={fix.run.files} /> : null}</> : null}
        {status === "ready" && fix ? (
          <>
            <button className="btn primary" type="button" disabled={!fix.patch} onClick={() => onCopy(fix.patch ?? "")}>Copy patch</button>
            <button className="btn ghost" type="button" onClick={() => void download(fix.key, FIX_PATCH_FILE, `${finding.id}.patch`)}>Download</button>
            <a className="btn ghost" href={onSharedNet(review)} target="_blank" rel="noreferrer">Send as a pull request on SharedNet</a>
            <span className="mono" style={{ color: "var(--faint)", flexBasis: "100%" }}>git checkout -b fix/{finding.id} {commit.slice(0, 7)} &amp;&amp; git apply {finding.id}.patch</span>
            {finding.category === "security" ? <p className="rv-note bad" style={{ flexBasis: "100%", margin: 0 }}>A pull request describes this security bug where anyone can read it, before it is fixed. Many projects ask for such reports in private first.</p> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
