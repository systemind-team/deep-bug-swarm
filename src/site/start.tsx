"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { FOCUS, reviewGoal, reviewTitle, type Focus } from "@/src/review/goal";
import { parseRepo, repoSlug } from "@/src/review/repo";
import { BUDGET_FOR, planTeam, readView, reviewConfig, SHAREDNET, SIZES, sizesFor, startRun, TIME_LIMITS } from "@/src/swarm/api";
import type { GoalModeView } from "@/src/swarm/contracts";
import { recentReviews, rememberReview, type Recent } from "@/src/swarm/recent";

import { KeyBox, useKey } from "./key-box";

const FOCUS_LABEL: Record<Focus, string> = { security: "Security", correctness: "Correctness", concurrency: "Concurrency", "data-loss": "Data loss", efficiency: "Quiet waste" };

/** Whether GitHub has a public repository by this name. Null when GitHub did not say (offline, rate limit): then the swarm finds out. */
async function onGitHub(owner: string, name: string): Promise<boolean | null> {
  try {
    const response = await fetch(`https://api.github.com/repos/${owner}/${name}`, { headers: { accept: "application/vnd.github+json" } });
    if (response.ok) return true;
    return response.status === 404 ? false : null;
  } catch {
    return null;
  }
}

/**
 * The start of a review: a repository, what to look hardest for, how many agents and for how long.
 * It writes the review's goal (`src/review/goal.ts`), has SharedNet plan the team, starts the run
 * under the person's key, and opens the review's page.
 */
export function Start() {
  const router = useRouter();
  const key = useKey();
  const [view, setView] = useState<GoalModeView | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [text, setText] = useState("");
  const [focus, setFocus] = useState<ReadonlySet<Focus>>(new Set(FOCUS));
  const [ours, setOurs] = useState(true);
  const [size, setSize] = useState(16);
  const [after, setAfter] = useState<(typeof TIME_LIMITS)[number]>("2h");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setRecent(recentReviews());
    const asked = new URLSearchParams(window.location.search).get("repo");
    if (asked && parseRepo(asked)) setText(asked);
  }, []);

  useEffect(() => {
    setView(null);
    setRefused(null);
    if (!key) return;
    let live = true;
    void readView().then((answer) => {
      if (!live) return;
      if (answer.ok) return setView(answer.value);
      setRefused(answer.refusal.status === 401 ? "SharedNet did not accept this key. Make a new one, or check that it was copied whole." : answer.refusal.message);
    });
    return () => { live = false; };
  }, [key]);

  const hostedOpen = (view?.hosted?.length ?? 0) > 0;
  const ownOn = view ? Object.values(view.agents).some((agent) => agent.status === "on") : false;
  const hosted = hostedOpen && (ours || !ownOn);
  // Before SharedNet has said whose agents this account runs on, every size is offered; most run on SharedNet's.
  const sizes = view ? sizesFor(hosted) : SIZES;
  const teamSize = sizes.includes(size) ? size : sizes[sizes.length - 1] ?? 16;
  const ready = Boolean(key && view?.configured && view.invited && (hostedOpen || ownOn));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const repo = parseRepo(text);
    if (!repo) return setNote("Paste a public GitHub repository, like github.com/owner/name.");
    if (!key) return setNote("Add your SharedNet API key below first.");
    if (!ready) return;
    setBusy(true);
    setNote(null);
    try {
      if ((await onGitHub(repo.owner, repo.name)) === false) return setNote(`GitHub has no public repository named ${repoSlug(repo)}. Deep Bug Swarm reads public repositories only for now.`);
      const goal = reviewGoal({ repo, focus: FOCUS.filter((item) => focus.has(item)) });
      const plan = await planTeam(goal, teamSize, hosted);
      if (!plan.ok) return setNote(plan.refusal.message);
      const requestKey = crypto.randomUUID();
      const run = await startRun({ goal, title: reviewTitle(repo), request_key: requestKey, output_language: "en", config: reviewConfig(plan.value.config, { after, budget: BUDGET_FOR[teamSize] ?? "50M" }) });
      if (!run.ok) return setNote(run.refusal.message);
      rememberReview({ key: requestKey, repo: repoSlug(repo), hosted, size: teamSize, at: new Date().toISOString() });
      router.push(`/r/${requestKey}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="dbs-start">
      <form onSubmit={(event) => void submit(event)} style={{ display: "grid", gap: 16 }}>
        <div className="field">
          <input id="repo" type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="github.com/owner/repo" aria-label="Repository" value={text} onChange={(event) => setText(event.target.value)} />
          <button className="btn primary" type="submit" disabled={busy || Boolean(key && !ready)}>{busy ? "Starting…" : "Find the bugs"}</button>
        </div>
        <div className="opts">
          {FOCUS.map((item) => (
            <label key={item}>
              <input
                type="checkbox"
                checked={focus.has(item)}
                onChange={(event) => setFocus((held) => { const next = new Set(held); if (event.target.checked) next.add(item); else if (next.size > 1) next.delete(item); return next; })}
              />
              {FOCUS_LABEL[item]}
            </label>
          ))}
        </div>
        <div className="opts">
          <span className="seg" role="group" aria-label="Agents">
            {sizes.map((count) => <button key={count} type="button" aria-pressed={teamSize === count} onClick={() => setSize(count)}>{count}</button>)}
          </span>
          <span>agents, for at most</span>
          <select className="rv-select" aria-label="Time limit" value={after} onChange={(event) => setAfter(event.target.value as (typeof TIME_LIMITS)[number])}>
            {TIME_LIMITS.map((limit) => <option key={limit} value={limit}>{limit.replace("h", limit === "1h" ? " hour" : " hours")}</option>)}
          </select>
          {hostedOpen && ownOn ? (
            <span className="seg" role="group" aria-label="Whose agents">
              <button type="button" aria-pressed={hosted} onClick={() => setOurs(true)}>SharedNet&rsquo;s agents</button>
              <button type="button" aria-pressed={!hosted} onClick={() => setOurs(false)}>My own</button>
            </span>
          ) : null}
        </div>
      </form>

      {note ? <p className="rv-note bad" role="alert">{note}</p> : null}
      <KeyBox keyHeld={key} refused={refused} />
      {key && view && !view.configured ? <p className="rv-note">The swarm is not switched on for this account yet.</p> : null}
      {key && view?.configured && !view.invited ? (
        <p className="rv-note">Your SharedNet account is not in the research preview yet. Enter your access code at <a href={`${SHAREDNET}/review`} target="_blank" rel="noreferrer">sharednet.ai/review</a>, then come back.</p>
      ) : null}
      {key && view?.configured && view.invited && !hostedOpen && !ownOn ? (
        <p className="rv-note">The swarm needs agents to run on. Connect your Codex or Claude Code plan in <a href={`${SHAREDNET}/prometheus`} target="_blank" rel="noreferrer">SharedNet</a> first.</p>
      ) : null}

      {recent.length ? (
        <section className="rv-recent" aria-label="Your reviews">
          <h2>Your reviews</h2>
          {recent.map((item) => (
            <Link key={item.key} href={`/r/${item.key}`}>
              <span>{item.repo}</span>
              <span>{item.size} agents · {new Date(item.at).toLocaleDateString("en", { month: "short", day: "numeric" })}</span>
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  );
}
