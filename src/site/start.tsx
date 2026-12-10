"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { FOCUS, reviewGoal, reviewTitle, type Focus } from "@/src/review/goal";
import { parseRepo, repoSlug } from "@/src/review/repo";
import { count, DEFAULT_TIER, TIERS, tierOf } from "@/src/review/tiers";
import { planFor, reviewConfig, SHAREDNET, startRun, type Refusal } from "@/src/swarm/api";
import { recentReviews, rememberReview, type Recent } from "@/src/swarm/recent";
import { sent, takeRefusal } from "@/src/swarm/starting";

import { PRIVATE_REVIEW, REPOSITORY, REVIEW_APP_INSTALL } from "./links";
import { SignedIn, SignIn, useWho } from "./sign-in";

const FOCUS_LABEL: Record<Focus, string> = { security: "Security", correctness: "Correctness", concurrency: "Concurrency", "data-loss": "Data loss", efficiency: "Quiet waste" };
/** What the person asked for, kept across the trip to SharedNet's sign-in and back. */
const PENDING = "deep-bug-swarm:pending:v1";
type Pending = { repo: string; agents: number; focus: Focus[] };

function readPending(): Pending | null {
  try {
    const held: unknown = JSON.parse(window.sessionStorage.getItem(PENDING) ?? "null");
    if (typeof held !== "object" || held === null) return null;
    const { repo, agents, focus } = held as Record<string, unknown>;
    if (typeof repo !== "string" || !parseRepo(repo) || typeof agents !== "number" || !Array.isArray(focus)) return null;
    return { repo, agents: tierOf(agents).agents, focus: FOCUS.filter((item) => focus.includes(item)) };
  } catch {
    return null;
  }
}
export function keepPending(value: Pending | null): void {
  try {
    if (value) window.sessionStorage.setItem(PENDING, JSON.stringify(value));
    else window.sessionStorage.removeItem(PENDING);
  } catch {
    // Without it the person presses the button once more after signing in.
  }
}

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

/** What SharedNet's refusal means for a person standing on this page. */
function explain(refusal: Refusal): React.ReactNode {
  if (refusal.code === "prometheus_not_invited") return <>Your SharedNet account is not in the research preview yet. Enter your access code at <a href={`${SHAREDNET}/review`} target="_blank" rel="noreferrer">sharednet.ai/review</a>, then press the button again.</>;
  if (refusal.code === "hosted_not_open" || refusal.code === "agent_not_signed_in") return <>Your SharedNet account has no agents to run a swarm on yet. Enter an access code at <a href={`${SHAREDNET}/review`} target="_blank" rel="noreferrer">sharednet.ai/review</a>, or connect your own Codex or Claude Code plan in <a href={`${SHAREDNET}/prometheus`} target="_blank" rel="noreferrer">SharedNet</a>, then press the button again.</>;
  return refusal.message;
}

/**
 * The start of a review: a repository and a size. The page writes the review's goal
 * (`src/review/goal.ts`), has SharedNet plan the team of that size, starts the run as the person,
 * and opens the review's page as soon as the team is planned, before the start is answered. A
 * person who is not signed in is asked to after they press the button, and the review they asked
 * for starts when they come back.
 */
export function Start() {
  const router = useRouter();
  const who = useWho();
  const [recent, setRecent] = useState<Recent[]>([]);
  const [text, setText] = useState("");
  const [agents, setAgents] = useState<number>(DEFAULT_TIER);
  const [focus, setFocus] = useState<ReadonlySet<Focus>>(new Set(FOCUS));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState<React.ReactNode>(null);
  const resumed = useRef(false);
  const tier = tierOf(agents);

  const start = useCallback(async (asked: Pending) => {
    const repo = parseRepo(asked.repo);
    if (!repo) return;
    const size = tierOf(asked.agents);
    setBusy(true);
    setNote(null);
    try {
      // A private repository is reviewed on SharedNet itself, which reads one through its GitHub App: this site cannot.
      if ((await onGitHub(repo.owner, repo.name)) === false) return setNote(<>GitHub has no public repository named {repoSlug(repo)}. Deep Bug Swarm reads public repositories only. If it is private, review it on <a href={PRIVATE_REVIEW}>SharedNet Code Review</a>, once <a href={REVIEW_APP_INSTALL} target="_blank" rel="noreferrer">SharedNet Review</a>, its GitHub App, is installed on it.</>);
      const goal = reviewGoal({ repo, focus: asked.focus.length ? asked.focus : [...FOCUS] });
      const plan = await planFor(goal, size.agents, undefined);
      if (!plan.ok) {
        if (plan.refusal.status === 401) return setAsking(true);
        return setNote(explain(plan.refusal));
      }
      // A team was planned, so this account may run one: the start is sent and the review's page
      // opens without waiting for the answer. That page takes it (`src/swarm/starting.ts`) and
      // brings the person back here with the reason if the start is refused after all. What was
      // asked stays kept until then, so the form is as they left it.
      const requestKey = crypto.randomUUID();
      keepPending(asked);
      sent(requestKey, startRun({ goal, title: reviewTitle(repo), request_key: requestKey, output_language: "en", config: reviewConfig(plan.value.config, { after: size.after, budget: size.budget }) }));
      rememberReview({ key: requestKey, repo: repoSlug(repo), hosted: plan.value.hosted, size: size.agents, at: new Date().toISOString() });
      router.push(`/r/${requestKey}`);
    } finally {
      setBusy(false);
    }
  }, [router]);

  useEffect(() => {
    setRecent(recentReviews());
    const query = new URLSearchParams(window.location.search);
    const asked = query.get("repo");
    if (asked && parseRepo(asked)) setText(asked);
    const signin = query.get("signin");
    if (signin) setNote(signin === "declined" ? "You did not allow Deep Bug Swarm on SharedNet, so nothing was started." : "Signing in with SharedNet did not finish. Try once more.");
    // Back from a review's page whose start was refused: say why.
    const refusal = takeRefusal();
    if (refusal) setNote(explain(refusal));
    const held = readPending();
    if (held) {
      setText(held.repo);
      setAgents(held.agents);
      setFocus(new Set(held.focus.length ? held.focus : FOCUS));
    }
  }, []);

  // Back from signing in: the review that was asked for starts, once.
  useEffect(() => {
    if (!who || resumed.current) return;
    resumed.current = true;
    const query = new URLSearchParams(window.location.search);
    if (query.get("start") !== "1") return;
    window.history.replaceState(null, "", window.location.pathname);
    const held = readPending();
    if (held) void start(held);
  }, [who, start]);

  useEffect(() => {
    if (who) setAsking(false);
  }, [who]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const repo = parseRepo(text);
    if (!repo) return setNote("Paste a public GitHub repository, like github.com/owner/name.");
    if (!tier.open) return setNote(<>A review by {count(tier.agents)} agents runs on credits and is opened account by account for now. <a href={`${REPOSITORY}/issues/new?title=${encodeURIComponent("A 1,024-agent review")}`} target="_blank" rel="noreferrer">Ask for one</a>, or start with 128.</>);
    const asked: Pending = { repo: text, agents: tier.agents, focus: FOCUS.filter((item) => focus.has(item)) };
    setNote(null);
    if (!who) {
      keepPending(asked);
      return setAsking(true);
    }
    void start(asked);
  }

  return (
    <div className="dbs-start">
      <form onSubmit={submit}>
        <div className="field big">
          <input id="repo" type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder="github.com/owner/repo" aria-label="Repository" value={text} onChange={(event) => setText(event.target.value)} />
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Starting…" : "Find the bugs"}</button>
        </div>
        <div className="dbs-pick">
          <span className="seg" role="group" aria-label="Agents">
            {TIERS.map((item) => <button key={item.agents} type="button" aria-pressed={agents === item.agents} onClick={() => setAgents(item.agents)}>{count(item.agents)}</button>)}
          </span>
          <span>agents · {tier.free > 0 ? `${tier.free === 1 ? "your first one is" : `your first ${tier.free} are`} free` : "on credits"}</span>
          <details className="dbs-more">
            <summary>What to look hardest for</summary>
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
          </details>
        </div>
      </form>

      {note ? <p className="rv-note bad" role="alert">{note}</p> : null}
      {asking && !who ? <SignIn next="/?start=1" why="Sign in to start it. The review runs on your SharedNet account, and you can close this page while it works." /> : null}
      {who ? <SignedIn who={who} /> : null}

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
