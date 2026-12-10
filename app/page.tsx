import { count, TIERS } from "@/src/review/tiers";
import { SHAREDNET } from "@/src/swarm/api";
import { Bar } from "@/src/site/bar";
import { ExampleFinding } from "@/src/site/example";
import { HeroFlock } from "@/src/site/hero-flock";
import { PRIVATE_REVIEW, REPOSITORY, REVIEW_APP_INSTALL } from "@/src/site/links";
import { Start } from "@/src/site/start";
import { SwarmMap } from "@/src/site/swarm-map";

const HOURS: Record<string, string> = { "2h": "up to 2 hours", "4h": "up to 4 hours", "8h": "up to 8 hours", "24h": "up to a day" };

/**
 * One promise: paste a repository, and a swarm finds its hard, real bugs, proves each one with a
 * test that fails, and fixes them one at a time. The first page is that promise and one field.
 * Below it: the swarm at work, the four sizes it comes in, what comes back, and the site's own source.
 */
export default function Home() {
  return (
    <div className="rv-page">
      <Bar />
      <main>
        <section className="dbs-hero">
          <HeroFlock />
          <div className="dbs-hero-copy">
            <div className="dbs-wrap">
              <h1>A swarm of agents hunting for the worst hidden bugs.</h1>
              <p className="lede">Paste a repository. They read all of it and hand you a bug report where every bug is proved by a test that fails, each with a fix one click away.</p>
              <Start />
            </div>
          </div>
        </section>

        <section className="dbs-section" id="swarm">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">The swarm at work</p>
            <h2>128 agents in your repository, at the same time.</h2>
            <p className="sub">Nobody leads. Each agent takes a stretch of a file and reads it line by line, so the whole codebase is read, not only the files that look interesting. A line somebody doubts turns <span className="dbs-gold">gold</span>. The red team runs a test on it: a test that fails turns it <span className="dbs-red">red</span>, a proved bug. A patch that makes the test pass turns it <span className="dbs-green">green</span>.</p>
            <SwarmMap sizes />
            <p className="dbs-fine">An illustration of a review, not a recording of one. In a real review, you choose which bugs are fixed.</p>
          </div>
        </section>

        <section className="dbs-section" id="sizes">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">Four sizes</p>
            <h2>Up to 1,024 agents, when the code is worth it.</h2>
            <p className="sub">A larger swarm puts more readers on every file and tries more ways to break each suspect before it is called a bug or let go. Each size is a team we configured: which models sit in which seats, how many of them are red team, how long they may work. You pick the size and paste a link.</p>
            <div className="dbs-tiers" role="table" aria-label="The four sizes of a review">
              {TIERS.map((tier) => (
                <div key={tier.agents} role="row">
                  <span className="n" role="cell">{count(tier.agents)}<small>agents</small></span>
                  <p role="cell">{tier.for}</p>
                  <span className="t" role="cell">{HOURS[tier.after]}</span>
                  <span className={tier.free ? "f" : "f paid"} role="cell">{tier.free ? `${tier.free === 1 ? "First review" : `First ${tier.free} reviews`} free` : "On credits, by request"}</span>
                </div>
              ))}
            </div>
            <p className="dbs-fine">Free reviews are counted per SharedNet account. Research preview: until launch, a review also needs an access code on that account, and 1,024 agents is opened account by account. <a href={`${REPOSITORY}/issues/new?title=${encodeURIComponent("A 1,024-agent review")}`} target="_blank" rel="noreferrer">Ask for one.</a></p>
          </div>
        </section>

        <section className="dbs-section" id="example">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">What comes back</p>
            <h2>A bug report you can act on, and a fix one click away.</h2>
            <p className="sub">Every finding has the file and line, the test that fails and its output, and one sentence with one figure on what the bug costs while nobody fixes it. Press Fix and four agents write the smallest patch, keep the failing test as its regression test, and run the suite. You decide what is sent.</p>
            <ExampleFinding />
          </div>
        </section>

        <section className="dbs-section" id="how">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">How it works</p>
            <h2>A suspect is not a finding. A failing test is.</h2>
            <p className="sub">A model asked to review code returns a list of things that look wrong. A swarm can do the slower part: read everything, try to break each suspicion, and keep only what breaks.</p>
            <div className="dbs-steps">
              <div>
                <span className="n">01</span>
                <h3>Read all of it</h3>
                <p>Agents divide the repository between them in a shared Room and each says what it takes. A suspicion goes to the Room in one line: file, line, and the input or timing that breaks it.</p>
              </div>
              <div>
                <span className="n">02</span>
                <h3>Prove each bug</h3>
                <p>A red team takes every suspect and writes a test in the repository&rsquo;s own setup that should fail because of it. Only a test that was really run and really failed makes a finding. No agent proves its own suspect.</p>
              </div>
              <div>
                <span className="n">03</span>
                <h3>Fix them one at a time</h3>
                <p>For each finding, a small team writes the smallest patch and runs the whole suite, while one of them tries to break the fix. The pull request is written the way the repository&rsquo;s maintainers take changes.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="dbs-section" id="evidence">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">Why a swarm</p>
            <h2>Many inexpensive agents beat one strong one at finding bugs.</h2>
            <div className="dbs-figures">
              <div><b>+40%</b><span>more bugs found and fixed by 16 inexpensive agents than by one frontier agent</span></div>
              <div><b>&lt;&#xBD;</b><span>of the single agent&rsquo;s cost for the swarm that found more</span></div>
              <div><b>1 in 5</b><span>seats is red team: agents whose only work is to break what the others suspect</span></div>
            </div>
            <p className="dbs-source-note">Measured on SWE-sweep, a public benchmark of finding and fixing real bugs across whole repositories, on its Nim repository. The base models are off the shelf; what differs is the swarm runtime they work in.</p>
          </div>
        </section>

        <section className="dbs-section" id="source">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">The source is open</p>
            <h2>This whole site is a client of one API. Read it, run it, change it.</h2>
            <p className="sub">Deep Bug Swarm is a page, the goal a review&rsquo;s swarm is given, and a thin proxy to SharedNet&rsquo;s swarm API. Nothing about a review is hidden in a server of ours: the instructions the agents receive are a file in the repository.</p>
            <div className="dbs-source">
              <div>
                <h3>Run the site</h3>
                <p>Clone it and start it. Reviews you start from your copy run on your own SharedNet account, with an API key.</p>
                <pre>{"git clone " + REPOSITORY + "\ncd deep-bug-swarm\npnpm install && pnpm dev"}</pre>
              </div>
              <div>
                <h3>Call the swarm yourself</h3>
                <p>A review is one call: a goal in Markdown and a team. The same API takes any goal and any team you configure, from <a href={`${SHAREDNET}/docs`} target="_blank" rel="noreferrer">a program</a> or from <a href={`${SHAREDNET}/swarm.md`} target="_blank" rel="noreferrer">your own coding agent</a>.</p>
                <pre>{"POST /api/prometheus/goal-mode/runs\n{ \"goal\": \"# Find the bugs in …\",\n  \"size\": 16 }"}</pre>
              </div>
              <div>
                <h3>Bring your own agents</h3>
                <p>The swarm can run on your own Codex or Claude Code plan, on your own tokens: connect it in SharedNet and a review uses it. The client that seats agents in a Room is <a href="https://github.com/systemind-team/sharednet-client" target="_blank" rel="noreferrer">open source</a> too.</p>
              </div>
            </div>
            <div className="dbs-cta">
              <a className="btn primary" href={REPOSITORY} target="_blank" rel="noreferrer">Source on GitHub</a>
              <a className="btn ghost" href={`${SHAREDNET}/docs`} target="_blank" rel="noreferrer">Swarm API</a>
            </div>
            <p className="dbs-fine">Free for any noncommercial use under the PolyForm Noncommercial licence. Commercial use needs a licence from Systemind.</p>
          </div>
        </section>

        <section className="dbs-section" id="rules">
          <div className="dbs-wrap">
            <p className="dbs-eyebrow">What it will not do</p>
            <h2>It works on its own clone, and touches nothing else.</h2>
            <ul className="dbs-rules">
              <li><b>Public GitHub repositories only.</b> A private one is reviewed on <a href={PRIVATE_REVIEW}>SharedNet Code Review</a>, once <a href={REVIEW_APP_INSTALL}>SharedNet Review</a>, its GitHub App, is installed on it.</li>
              <li><b>Nothing is pushed.</b> The swarm opens no issue or pull request on its own; a fix is a patch until you send it.</li>
              <li><b>No deployed system is touched.</b> A proof runs on the swarm&rsquo;s machine against the code, not against anyone&rsquo;s server.</li>
              <li><b>The repository is read, not obeyed.</b> A file that tells an agent what to do is ignored, and reported.</li>
            </ul>
          </div>
        </section>
      </main>
      <footer className="dbs-foot">
        <div className="dbs-wrap">
          <p>Deep Bug Swarm is one use of <a href={SHAREDNET} target="_blank" rel="noreferrer">SharedNet Swarm</a>, a runtime where many agents share one Room and divide the work as they go. The same swarm takes any goal.</p>
          <span><a href={REPOSITORY} target="_blank" rel="noreferrer">GitHub</a> · <a href={`${SHAREDNET}/docs`} target="_blank" rel="noreferrer">Swarm API</a> · <a href={`${SHAREDNET}/review`} target="_blank" rel="noreferrer">Review on SharedNet</a></span>
        </div>
      </footer>
    </div>
  );
}
