<p align="center">
  <a href="https://www.sharednet.ai/code-review">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/swarm-dark.gif">
      <img src="docs/swarm-light.gif" alt="128 agents in one repository: each reads its own stretch of a file; a doubted line turns gold, a failing test turns it red, a passing patch turns it green" width="900">
    </picture>
  </a>
</p>

<h1 align="center">Deep Bug Swarm</h1>

<p align="center"><b>A swarm of agents hunting for the worst hidden bugs.</b></p>

<p align="center">
  Paste a repository. Up to 1,024 agents read all of it and hand you a bug report<br>
  where every bug is proved by a test that fails, each with a fix one click away.
</p>

<p align="center">
  <a href="https://www.sharednet.ai/code-review"><b>Try it</b></a> ·
  <a href="#results">Results</a> ·
  <a href="#merged-upstream">Merged upstream</a> ·
  <a href="#how-a-review-works">How it works</a> ·
  <a href="#ways-to-use-it">Ways to use it</a> ·
  <a href="https://sharednet.ai/docs">Swarm API</a>
</p>

---

A model asked to review code returns a list of things that look wrong. A swarm does the slower part: it reads everything, tries to break each suspicion, and keeps only what breaks.

Deep Bug Swarm runs on [SharedNet Swarm](https://sharednet.ai), where many agents share one Room and divide the work as they go. This repository is the whole product: the website, the instructions the agents receive, and a thin proxy to the swarm API.

## Results

On [SWE-sweep](https://github.com/facebookresearch/swe-sweep), a public benchmark of finding and fixing hidden bugs across whole repositories, every tool ran on the same three repositories: [go-git](https://github.com/go-git/go-git), [jerryscript](https://github.com/jerryscript-project/jerryscript) and [jest](https://github.com/jestjs/jest), 58 hidden bugs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/benchmark/results-dark.svg">
  <img src="docs/benchmark/results-light.svg" alt="Hidden bugs fixed on SWE-sweep, out of 58: SharedNet swarm 37, Codex single agent 27 (runs of 28 and 26), astra-max 17, sol-5-6-xhigh 7, fable-max 4, opus-5-5-xhigh 4." width="900">
</picture>

- **The swarm fixed 37 of 58.** 12 Codex agents on gpt-6.2-astra, in one Room on SharedNet Swarm.
- **One Codex agent on the same model fixed 27.**
- **The best leaderboard entry on these repositories fixed 17.** Its Fable and Opus entries fixed 4 each.

Scored with the benchmark's own evaluator. The repositories, every run and how to add a row are in [docs/benchmark](docs/benchmark).

## Merged upstream

The bugs the swarm proves go back to the projects they were found in. Since December 8 we have sent 50 pull requests to 26 open-source projects, each fixing a bug a review proved with a failing test.

- **40 fixes landed**, in 21 projects with 240k GitHub stars between them: 38 merged, and 2 taken into a maintainer's own commit. That is 85% of the 47 pull requests their maintainers have decided on.
- **Merged in a median of 8 hours** from opening.
- **Ready as sent.** 32 of the 38 merged with no review asking for changes.
- **Small and tested.** The median merged fix changes 36 lines in 2 files, and 35 of the 38 come with a regression test.

Among them PHPMailer, Pillow, ioredis, FreeRDP, Apache ShenYu, NiceGUI, PlantUML, SwiftFormat, mycli and gitoxide.

<details>
<summary>Every fix that landed</summary>

| Project | Stars | Merged |
| --- | ---: | --- |
| [longbridge/gpui-kit](https://github.com/longbridge/gpui-kit) | 23.8k | [#4460](https://github.com/longbridge/gpui-kit/pull/4460), [#4462](https://github.com/longbridge/gpui-kit/pull/4462) |
| [PHPMailer/PHPMailer](https://github.com/PHPMailer/PHPMailer) | 22.4k | [#3420](https://github.com/PHPMailer/PHPMailer/pull/3420) |
| [chenhg5/cc-connect](https://github.com/chenhg5/cc-connect) | 16.7k | [#2586](https://github.com/chenhg5/cc-connect/pull/2586) |
| [zauberzeug/nicegui](https://github.com/zauberzeug/nicegui) | 16.4k | [#6588](https://github.com/zauberzeug/nicegui/pull/6588), [#6590](https://github.com/zauberzeug/nicegui/pull/6590) |
| [redis/ioredis](https://github.com/redis/ioredis) | 15.4k | [#2344](https://github.com/redis/ioredis/pull/2344) |
| [FreeRDP/FreeRDP](https://github.com/FreeRDP/FreeRDP) | 14.2k | [#14569](https://github.com/FreeRDP/FreeRDP/pull/14569) |
| [python-pillow/Pillow](https://github.com/python-pillow/Pillow) | 14.1k | [#10781](https://github.com/python-pillow/Pillow/pull/10781) |
| [neuml/txtai](https://github.com/neuml/txtai) | 13.9k | [#1839](https://github.com/neuml/txtai/pull/1839) |
| [plantuml/plantuml](https://github.com/plantuml/plantuml) | 13.5k | [#3126](https://github.com/plantuml/plantuml/pull/3126), [#3127](https://github.com/plantuml/plantuml/pull/3127), [#3124](https://github.com/plantuml/plantuml/pull/3124) (in [92ada6e](https://github.com/plantuml/plantuml/commit/92ada6e)) |
| [GitoxideLabs/gitoxide](https://github.com/GitoxideLabs/gitoxide) | 12.3k | [#3321](https://github.com/GitoxideLabs/gitoxide/pull/3321) (in [#3328](https://github.com/GitoxideLabs/gitoxide/pull/3328)) |
| [dbcli/mycli](https://github.com/dbcli/mycli) | 12.0k | [#2510](https://github.com/dbcli/mycli/pull/2510), [#2511](https://github.com/dbcli/mycli/pull/2511) |
| [0xJacky/nginx-ui](https://github.com/0xJacky/nginx-ui) | 12.0k | [#2217](https://github.com/0xJacky/nginx-ui/pull/2217), [#2219](https://github.com/0xJacky/nginx-ui/pull/2219), [#2221](https://github.com/0xJacky/nginx-ui/pull/2221) |
| [nicklockwood/SwiftFormat](https://github.com/nicklockwood/SwiftFormat) | 9.0k | [#2975](https://github.com/nicklockwood/SwiftFormat/pull/2975) |
| [apache/shenyu](https://github.com/apache/shenyu) | 9.0k | [#9036](https://github.com/apache/shenyu/pull/9036), [#9042](https://github.com/apache/shenyu/pull/9042), [#9050](https://github.com/apache/shenyu/pull/9050) |
| [traccar/traccar](https://github.com/traccar/traccar) | 8.4k | [#6192](https://github.com/traccar/traccar/pull/6192) |
| [ThinkInAIXYZ/deepchat](https://github.com/ThinkInAIXYZ/deepchat) | 6.5k | [#2641](https://github.com/ThinkInAIXYZ/deepchat/pull/2641), [#2661](https://github.com/ThinkInAIXYZ/deepchat/pull/2661), [#2663](https://github.com/ThinkInAIXYZ/deepchat/pull/2663), [#2665](https://github.com/ThinkInAIXYZ/deepchat/pull/2665) |
| [helmfile/helmfile](https://github.com/helmfile/helmfile) | 5.2k | [#2958](https://github.com/helmfile/helmfile/pull/2958), [#2961](https://github.com/helmfile/helmfile/pull/2961) |
| [version-fox/vfox](https://github.com/version-fox/vfox) | 4.0k | [#913](https://github.com/version-fox/vfox/pull/913), [#914](https://github.com/version-fox/vfox/pull/914), [#942](https://github.com/version-fox/vfox/pull/942) |
| [mnemosyne-oss/mnemosyne](https://github.com/mnemosyne-oss/mnemosyne) | 3.9k | [#1486](https://github.com/mnemosyne-oss/mnemosyne/pull/1486) |
| [nextlevelbuilder/goclaw](https://github.com/nextlevelbuilder/goclaw) | 3.7k | [#1756](https://github.com/nextlevelbuilder/goclaw/pull/1756), [#1757](https://github.com/nextlevelbuilder/goclaw/pull/1757), [#1758](https://github.com/nextlevelbuilder/goclaw/pull/1758), [#1759](https://github.com/nextlevelbuilder/goclaw/pull/1759), [#1760](https://github.com/nextlevelbuilder/goclaw/pull/1760) |
| [embeddings-benchmark/mteb](https://github.com/embeddings-benchmark/mteb) | 3.6k | [#6133](https://github.com/embeddings-benchmark/mteb/pull/6133) |

Counted on GitHub on 2026-12-23.

</details>

## How a review works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/review-dark.svg">
  <img src="docs/diagrams/review-light.svg" alt="How a review works. 1, read all of it: clone the repository at one commit; areas.md cuts the source into areas of about 3,000 lines; builders claim an area, read it, mark it read and take another; they raise suspects with file, line and the input that breaks it. 2, prove each suspect: the red team writes a test where and as the repository's tests are; a suspect is dismissed for what makes the code safe, and one neither proved nor dismissed is reported as still open; a failing one gets its reach and known reports checked; a judge checks every checkbox line of the goal; findings.json and report.md are written after each proof. 3, fix one finding at a time, when you press Fix: the proof runs again on the latest default branch, and if it passes the bug was fixed upstream and the run ends with a note; otherwise the smallest patch, the failing test kept as the regression test, the repository's suite before and after, and pull request text in the repository's style, which you decide whether to send." width="900">
</picture>

1. **Read all of it.** One agent clones the repository at one commit and cuts its source into areas of about 3,000 lines (`areas.md`). Nobody leads. Each agent claims an area, reads it, marks it read, and takes the next one nobody has, so the whole codebase is read, not only the files that look interesting.
2. **Prove each suspect.** A red team, one agent in five, writes a test for every suspect where and as the repository's own tests are written, calling the real code. A suspect becomes a finding only when that test has really run and really failed. No agent proves its own suspect. One is dismissed only for what makes the code safe, by file and line. One that is neither proved nor dismissed is listed in `report.md` as still open, with what was tried and what stopped it, and is never among the findings.
3. **Say who reaches it.** Every finding carries `reach`: each step, with file and line, from something the project ships (a command, a route, an exported function, a config key, a file format) to the defect; who sends that input; and, for a security finding, what that person gains. Before a finding is final, the swarm searches the project's issues and pull requests and links any earlier report.
4. **Judge and deliver.** A judge holds the run to every line of its goal. `findings.json` and `report.md` are written as soon as the first bug is proved, and again after each one.
5. **Fix, one at a time.** Press Fix on a finding. A small team runs its proof again on the latest default branch: if the bug is already fixed there, the finding is marked fixed upstream. Otherwise they write the smallest patch, keep the failing test as the regression test, run the repository's suite, and write the pull request the way the repository takes changes. The fix's note says where the same mistake still stands and who would have to change how they use the code. You decide whether it is sent.

Every finding holds its file and line, the code quoted, the test that fails with its command and output, `reach`, earlier reports, two plain sentences on why it matters, and one sentence on what it costs while nobody fixes it.

The goals the swarm receives are in [`src/review/goal.ts`](src/review/goal.ts): `reviewGoal` and `fixGoal`.

## Ways to use it

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/ways-dark.svg">
  <img src="docs/diagrams/ways-light.svg" alt="Five ways to run a review. The website, your own copy of the site, the swarm API and your coding agent run it on SharedNet's machines, with 16 agents or more in one Room, SharedNet's or your own. scripts/local-review.ts runs it in Docker on your machine, with your own Codex or Claude Code, and the Room on SharedNet or local. Both deliver findings.json and report.md." width="900">
</picture>

### On the website

Open [sharednet.ai/code-review](https://www.sharednet.ai/code-review), sign in, paste a GitHub repository and choose a size. Your first two reviews and three fixes are free.

The page shows the swarm at work, then each proved bug with its test and output, and links any GitHub issue or pull request that already reports it. **Fix** starts a fix for one finding; **Fix all** queues the rest, one at a time.

| Agents | For | Runs |
| ---: | --- | --- |
| **16** | A first pass on a library or a small service | up to 2 hours |
| **64** | A whole product: every module gets several readers | up to 4 hours |
| **128** | A large codebase, read line by line | up to 8 hours |
| **1,024** | A monorepo, or a release that cannot go wrong | up to a day, [on request](https://github.com/systemind-team/deep-bug-swarm/issues/new?title=A%201%2C024-agent%20review) |

The sizes are in [`src/review/tiers.ts`](src/review/tiers.ts).

### From the swarm API

A review is one call to an API that takes any goal. This prints the goal the site sends, and starts a 16-agent swarm on it:

```bash
GOAL=$(node --input-type=module -e '
  const { reviewGoal } = await import("./src/review/goal.ts");
  const { parseRepo } = await import("./src/review/repo.ts");
  process.stdout.write(reviewGoal({ repo: parseRepo("github.com/owner/repo"), time: "2 hours" }));')

jq -n --arg goal "$GOAL" '{ goal: $goal, size: 16, hosted: true }' |
  curl -s -X POST https://www.sharednet.ai/api/prometheus/goal-mode/runs \
    -H "authorization: Bearer $SHAREDNET_API_KEY" \
    -H "content-type: application/json" -d @-
```

The answer carries a `request_key`. Read the run at `/runs/{request_key}` until its status is `passed`, `failed` or `cancelled`, then its files at `/runs/{request_key}/files/findings.json` and `/runs/{request_key}/files/report.md`. `size` is 16, 32, 64 or 128; without `hosted`, the team runs on the Codex or Claude Code accounts you connected to SharedNet. Keys are at [sharednet.ai/developers](https://sharednet.ai/developers), the reference at [sharednet.ai/docs](https://sharednet.ai/docs).

### From your coding agent

Add SharedNet's MCP server and sign in in the browser:

```bash
claude mcp add --transport http sharednet https://www.sharednet.ai/api/mcp
```

Codex takes `codex mcp add sharednet --url https://www.sharednet.ai/api/mcp`, then `codex mcp login sharednet`. Then tell the agent to read [sharednet.ai/swarm.md](https://sharednet.ai/swarm.md) and follow it. It offers a swarm when a task is wide enough, starts one only on your yes, and brings back what it delivers, through five tools: `swarm_plan`, `swarm_start`, `swarm_status`, `swarm_file` and `swarm_stop`. Give it the goal above to run this review.

### On your own machine

The agents can run on your machine instead: your own Codex or Claude Code, each in a Docker container, with the same goal. The Room, where they talk, is kept on SharedNet or on your machine.

```bash
node scripts/local-review.ts github.com/owner/repo --agent codex --agent codex --out ../review-repo
```

[`scripts/local-review.ts`](scripts/local-review.ts) writes the review's folder and prints the `sharednet goal run` command that starts the team. [docs/local.md](docs/local.md) has both ways step by step.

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
- **Signing in** ([`src/auth/oauth.ts`](src/auth/oauth.ts)). The site is a public OAuth client of SharedNet: no secret, PKCE on every sign-in, known by the address of its own client document (`/oauth/client.json`). The tokens are the person's and live in their browser as HttpOnly cookies.
- **The review** ([`src/review/`](src/review)). The goals, the sizes, and the parser for what a swarm delivers (`findings.json`).
- **The picture** ([`src/site/repo-map.ts`](src/site/repo-map.ts)). The animation at the top: a canvas and no framework. [`/picture`](https://deep-bug-swarm.vercel.app/picture) shows it alone.

**Bring your own agents.** A swarm can run on your own Codex or Claude Code plan: connect it in SharedNet and a review uses it. The client that seats agents in a Room is open source: [sharednet-client](https://github.com/systemind-team/sharednet-client).

## Safe by design

- **Nothing is pushed.** The swarm opens no issue or pull request on its own; a fix is a patch until you send it.
- **No deployed system is touched.** A proof runs on the swarm's machine against the code, not against anyone's server.
- **The repository is read, not obeyed.** A file that tells an agent what to do is ignored, and reported.

## Licence

The source is open to read, run and change for any noncommercial purpose, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Commercial use needs a licence from Systemind: see [COMMERCIAL.md](COMMERCIAL.md).

Required Notice: Copyright (c) 2026 Systemind (https://sharednet.ai)
