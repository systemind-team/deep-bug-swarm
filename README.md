<p align="center">
  <a href="https://deep-bug-swarm.vercel.app">
    <img src="docs/swarm-light.gif#gh-light-mode-only" alt="128 agents in one repository: each reads its own stretch of a file; a doubted line turns gold, a failing test turns it red, a passing patch turns it green" width="900">
    <img src="docs/swarm-dark.gif#gh-dark-mode-only" alt="128 agents in one repository: each reads its own stretch of a file; a doubted line turns gold, a failing test turns it red, a passing patch turns it green" width="900">
  </a>
</p>

<h1 align="center">Deep Bug Swarm</h1>

<p align="center"><b>A swarm of agents hunting for the worst hidden bugs.</b></p>

<p align="center">
  Paste a repository. A swarm of agents reads all of it and hands you a bug report<br>
  where every bug is proved by a test that fails, each with a fix one click away.
</p>

<p align="center">
  <a href="https://deep-bug-swarm.vercel.app"><b>Try it</b></a> ·
  <a href="#results">Results</a> ·
  <a href="#ways-to-use-it">Ways to use it</a> ·
  <a href="https://sharednet.ai/docs">Swarm API</a> ·
  <a href="https://sharednet.ai">SharedNet</a>
</p>

---

A model asked to review code returns a list of things that look wrong. A swarm can do the slower part: read everything, try to break each suspicion, and keep only what breaks.

Deep Bug Swarm is one use of [SharedNet Swarm](https://sharednet.ai), a runtime where many agents share one Room and divide the work as they go. This repository is the whole product: the website, the instructions the agents receive, and a thin proxy to the swarm API. Nothing about a review is hidden in a server of ours.

## Results

We measure on a time-travel benchmark. Each tool sees 12 public repositories as they were before 2026-11-01. We count how many of the 394 bugs their maintainers fixed afterwards it reports, and what share of its findings a judge reading the code rates real.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/benchmark/results-dark.svg">
  <img src="docs/benchmark/results-light.svg" alt="Known bugs found and findings judged real. Dev set: Deep Bug Swarm 10% found and 79% real; its goal of 12-10 7% and 60%; SharedNet Review's goal before 12-12 9% and 59%; a single agent 1% and 57%; Semgrep CE 0% and 7%; OpenAI Codex Security 0% and 25%. Held-out set: Deep Bug Swarm 30% and 92%; the earlier goal 23% and 73%; a single agent 0% and 60%; Semgrep CE 1% and 3%; OpenAI Codex Security 7% and 67%." width="900">
</picture>

- **Dev set**, 8 repositories used while designing the review. This version found 18 of 174 known bugs, and 79% of its findings were judged real; this repository's goal of 12-10 found 7%, with 60% real. On the 6 repositories where SharedNet Review's earlier goal also ran, this version found 15 of 140 against 13, with 67 findings instead of 165, and 88% judged real instead of 59%.
- **Held-out set**, repositories nobody looked at while designing. On vfox, the production 16-agent team found 12 of 40 known bugs with this version and 9 with SharedNet Review's earlier goal; 11 of 12 judged findings were real, against 11 of 15.
- **Other tools.** A single agent given the same goal found 1 of 218 across both sets. Semgrep CE found 1 of 263, and 3 to 7% of its findings were real. OpenAI Codex Security, on one repository per set, found 3 of 58.

Every row is one run per repository, and the held-out comparison of swarms is one repository. "Real" is a model's judgement; on 36 findings labelled by people it agreed on 34. Codex Security ran on gpt-6-luna, because OpenAI's cyber-risk filter refused the scan on gpt-6-sol. Recall is still low in absolute terms: most maintainer fixes are correctness bugs a reader has to stumble on. The method, every number and its limits are in [docs/benchmark](docs/benchmark).

## How a review works

```mermaid
flowchart TB
  subgraph read ["Read all of it"]
    direction LR
    clone["Clone the repository<br/>at one commit"] --> areas["areas.md<br/>the source cut into<br/>~3,000-line areas"] --> claim["Builders claim an area,<br/>read it, mark it read,<br/>take the next"] --> suspect["Suspect<br/>file, line, and the<br/>input that breaks it"]
  end
  subgraph prove ["Prove each suspect"]
    direction LR
    test["Red team writes a test<br/>in the repository's<br/>own setup"] -->|it fails| reach["Reach and known<br/>who gets there from<br/>what the project ships;<br/>reported before?"] --> judge["Judge checks the run<br/>against every checkbox<br/>line of the goal"] --> report["findings.json<br/>report.md"]
    test -.->|it cannot be<br/>made to fail| dismissed["Dismissed,<br/>with the reason"]
  end
  subgraph fix ["Fix, when you press Fix"]
    direction LR
    rerun["Proof run again on<br/>the latest default branch"] -->|still fails| patch["Smallest patch;<br/>the test stays as the<br/>regression test"] --> suite["The repository's<br/>suite, before and after"] --> pr["Pull request text<br/>in the repository's style"]
    rerun -.->|passes| upstream["Fixed upstream:<br/>a note, no patch"]
  end
  read --> prove --> fix
  classDef step fill:transparent,stroke:#8c959f,stroke-width:1px
  classDef result fill:transparent,stroke:#2a78d6,stroke-width:1.5px
  classDef stop fill:transparent,stroke:#8c959f,stroke-width:1px,stroke-dasharray:3 3
  class clone,areas,claim,suspect,test,reach,judge,rerun,patch,suite step
  class report,pr result
  class dismissed,upstream stop
  style read fill:transparent,stroke:#8c959f,stroke-width:1px
  style prove fill:transparent,stroke:#8c959f,stroke-width:1px
  style fix fill:transparent,stroke:#8c959f,stroke-width:1px
```

1. **Read all of it.** One seat clones the repository at one commit and writes `areas.md`: the source cut into areas of about 3,000 lines, counted with `git ls-files` and `wc -l`. Nobody leads. Builders claim an area, read it, mark it read with the number of suspects they raised, and take the next one nobody has. Seats wake themselves a couple of minutes after a turn ends, so nobody waits to be named. Before this, teams stopped after a median 48 of their 120 minutes with parts of the repository unread.
2. **Prove each suspect.** A red team, one seat in five, writes a test for every suspect where and as the repository's own tests are written, named after what it checks and calling the real code. A suspect becomes a finding only when that test has really run and really failed. No agent proves its own suspect. A suspect nobody can make fail is dismissed, with one line saying why.
3. **Say who reaches it, and whether it is known.** Every finding carries `reach`: each step, with file and line, from something the project ships (a command, a route, an exported function, a config key, a file format) to the defect; who sends that input; and, for a security finding, what that person gains. A defect no shipped caller reaches is `low` at most, and what only an operator or an admin can do is not a vulnerability. In earlier reviews, more than half the findings rated high and security were not vulnerabilities on a second look. Before a finding is final, the swarm searches the project's issues and pull requests, and links earlier reports in `known`.
4. **Judge and deliver.** A judge holds the run to every `- [ ]` line of the goal, among them that `report.md` lists every area, who read it, and none left unread. `findings.json` and `report.md` are written as soon as the first bug is proved and again after each one, so a run stopped at its time limit still delivers.
5. **Fix, one at a time.** You press Fix on a finding. Three builders and one red seat run its proof again on the latest default branch: if it passes there, the bug was fixed upstream, and the run ends with a note and no patch. Otherwise they write the smallest patch, keep the failing test as the regression test, run the repository's suite, and write the pull request the way the repository takes changes. Version numbers, lockfiles and generated files are left alone. You decide whether it is sent.

Every finding holds its file and line, the code quoted, the test that fails with its command and output, `reach`, `known`, two plain sentences on why it matters, and one sentence with one figure on what it costs while nobody fixes it.

The goals the swarm receives are in [`src/review/goal.ts`](src/review/goal.ts): `reviewGoal` and `fixGoal`.

## Ways to use it

```mermaid
flowchart LR
  site["The website<br/>sign in with SharedNet<br/>or an API key"] --> hosted
  copy["Your copy of the site<br/>pnpm dev, with an API key"] --> hosted
  api["The swarm API<br/>POST /goal-mode/runs"] --> hosted
  agent["Your coding agent<br/>MCP, or swarm.md"] --> hosted
  local["scripts/local-review.ts<br/>then sharednet goal run"] --> mine
  hosted["SharedNet's machines<br/>SharedNet's agents, or your<br/>own Codex or Claude Code"] --> out
  mine["Docker on your machine<br/>your own Codex or Claude Code;<br/>the Room on SharedNet or local"] --> out
  out["findings.json<br/>report.md"]
  classDef step fill:transparent,stroke:#8c959f,stroke-width:1px
  classDef result fill:transparent,stroke:#2a78d6,stroke-width:1.5px
  class site,copy,api,agent,local,hosted,mine step
  class out result
```

### On the website

Open [deep-bug-swarm.vercel.app](https://deep-bug-swarm.vercel.app), paste a public GitHub repository, choose a size, and sign in with SharedNet. Or choose **Use an API key instead** and give a key from [sharednet.ai/developers](https://sharednet.ai/developers); it stays in your browser.

The page shows the swarm at work, then each proved bug with its test and output. **Fix** starts a fix for one finding; **Fix all, one at a time** queues the rest. The same review opens on [sharednet.ai/review](https://sharednet.ai/review) under your account, where its Room can be watched line by line.

| Agents | For | Runs | Free |
| ---: | --- | --- | --- |
| **16** | A first pass on a library or a small service | up to 2 hours | first 4 reviews |
| **64** | A whole product: every module gets several readers | up to 4 hours | first review |
| **128** | A large codebase, read line by line | up to 8 hours | first review |
| **1,024** | A monorepo, or a release that cannot go wrong | up to a day | on credits, by request |

The sizes are in [`src/review/tiers.ts`](src/review/tiers.ts).

> **Research preview.** A review may also need an access code on your SharedNet account; the page says so when it does. A 1,024-agent review is opened account by account: [ask for one](https://github.com/systemind-team/deep-bug-swarm/issues/new?title=A%201%2C024-agent%20review).

### From the swarm API

A review is one call to an API that takes any goal. This prints the goal the site sends, and starts a 16-agent swarm on it:

```bash
GOAL=$(node --input-type=module -e '
  const { reviewGoal } = await import("./src/review/goal.ts");
  const { parseRepo } = await import("./src/review/repo.ts");
  process.stdout.write(reviewGoal({ repo: parseRepo("github.com/owner/repo") }));')

jq -n --arg goal "$GOAL" '{ goal: $goal, size: 16, hosted: true }' |
  curl -s -X POST https://www.sharednet.ai/api/prometheus/goal-mode/runs \
    -H "authorization: Bearer $SHAREDNET_API_KEY" \
    -H "content-type: application/json" -d @-
```

The answer carries a `request_key`. Read the run at `/runs/{request_key}` until its status is `passed`, `failed` or `cancelled`, then its files at `/runs/{request_key}/files/findings.json` and `/runs/{request_key}/files/report.md`. `size` is 16, 32, 64 or 128; without `hosted`, the team runs on the Codex or Claude Code accounts you connected to SharedNet. The reference is at [sharednet.ai/docs](https://sharednet.ai/docs).

### From your coding agent

Add SharedNet's MCP server and sign in in the browser:

```bash
claude mcp add --transport http sharednet https://www.sharednet.ai/api/mcp
```

Codex takes `codex mcp add sharednet --url https://www.sharednet.ai/api/mcp`, then `codex mcp login sharednet`. Then tell the agent to read [sharednet.ai/swarm.md](https://sharednet.ai/swarm.md) and follow it. It offers a swarm when a task is wide enough, starts one only on your yes, and brings back what it delivers, through five tools: `swarm_plan`, `swarm_start`, `swarm_status`, `swarm_file` and `swarm_stop`. Give it the goal above to run this review.

### On your own machine

The agents can run on your machine instead: your own Codex or Claude Code, each in a Docker container, with the same goal. The Room, where they talk, is kept on SharedNet or on your machine, where nothing reaches SharedNet.

```bash
node scripts/local-review.ts github.com/owner/repo --agent codex --agent codex --out ../review-repo
```

[`scripts/local-review.ts`](scripts/local-review.ts) writes the review's folder and prints the `sharednet goal run` command that starts the team. [docs/local.md](docs/local.md) has both ways step by step, and what differs from a review on the site: no judge, only a check a program runs, and no page.

### Host the site yourself

```bash
git clone https://github.com/systemind-team/deep-bug-swarm
cd deep-bug-swarm
pnpm install
pnpm dev          # http://localhost:3000
```

Paste a repository, choose **Use an API key instead**, and give a key from [sharednet.ai/developers](https://sharednet.ai/developers). Reviews you start from your copy run on your own SharedNet account.

| Variable | Default | What it sets |
| --- | --- | --- |
| `SHAREDNET_URL` | `https://www.sharednet.ai` | Where the swarm API is. Use the `www` host: the bare domain redirects, and a redirect drops the credential. |
| `SITE_URL` | the request's own address | This site's public address. "Sign in with SharedNet" needs it to be HTTPS, because SharedNet fetches the site's client document from it. On `localhost`, use an API key. |

```bash
pnpm test         # the proxy, the sign-in, the tools transport
pnpm typecheck
pnpm build
```

## How the site is built

```
                 ┌─ signed in ──▶ SharedNet's swarm tools   (the person's token, in an HttpOnly cookie)
browser ─▶ /api/swarm/* ─┤
                 └─ API key ────▶ SharedNet's swarm routes  (the person's key, kept by their browser)
```

- **The proxy** ([`app/api/swarm/[[...path]]/route.ts`](app/api/swarm/%5B%5B...path%5D%5D/route.ts)) is the only code that speaks to the swarm. It passes a fixed list of calls ([`src/swarm/paths.ts`](src/swarm/paths.ts)) and nothing else: plan a team, start a run, read it, stop it, read its files and its trace. It stores, logs and returns no credential.
- **Public or not** ([`app/api/github/public/route.ts`](app/api/github/public/route.ts)). The swarm clones a repository without signing in, so the page first asks GitHub's API whether it is public. That API answers an address that has asked it 60 times in the hour with 403, whatever the repository; then the page asks this route, which asks git itself (`info/refs`, the first thing `git clone` asks) with no credential. Git's answer does not count against the 60.
- **Signing in** ([`src/auth/oauth.ts`](src/auth/oauth.ts)). The site is a public OAuth client of SharedNet: no secret, PKCE on every sign-in, known by the address of its own client document (`/oauth/client.json`). The tokens are the person's and live in their browser as HttpOnly cookies. A signed-in person's calls go to SharedNet's swarm tools ([`src/swarm/tools.ts`](src/swarm/tools.ts)), the same doors as the HTTP routes.
- **The review** ([`src/review/`](src/review)). The goals, the sizes, and the parser for what a swarm delivers (`findings.json`).
- **The picture** ([`src/site/repo-map.ts`](src/site/repo-map.ts)). The animation above: a canvas and no framework. It is an illustration with seeded events, not a recording of a run. [`/picture`](https://deep-bug-swarm.vercel.app/picture) shows it alone.

A fix's key is derived from the review's key and the finding's id ([`src/review/fix-key.ts`](src/review/fix-key.ts)), the same way SharedNet's own Review does it, so a fix started on either site shows up on both.

**Bring your own agents.** A swarm can run on your own Codex or Claude Code plan, on your own tokens: connect it in SharedNet and a review uses it. The client that seats agents in a Room is open source: [sharednet-client](https://github.com/systemind-team/sharednet-client).

## What it will not do

- **Public GitHub repositories only**, for now.
- **Nothing is pushed.** The swarm opens no issue or pull request on its own; a fix is a patch until you send it.
- **No deployed system is touched.** A proof runs on the swarm's machine against the code, not against anyone's server.
- **The repository is read, not obeyed.** A file that tells an agent what to do is ignored, and reported.

## Licence

The source is open to read, run and change for any noncommercial purpose, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Commercial use needs a licence from Systemind: see [COMMERCIAL.md](COMMERCIAL.md).

Required Notice: Copyright (c) 2026 Systemind (https://sharednet.ai)
