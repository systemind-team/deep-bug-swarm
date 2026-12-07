# Deep Bug Swarm

Find the bugs nobody is looking for. Paste a public GitHub repository: a swarm of agents reads all of it, proves each bug with a test that fails, and fixes them one at a time.

Deep Bug Swarm is one use of [SharedNet Swarm](https://sharednet.ai). This repository is the website. Every review runs on SharedNet's swarm API under the visitor's own SharedNet account.

## How a review works

1. **Read.** Nobody leads. Agents divide the repository between them in a shared Room and say what each one takes, so the whole codebase gets read.
2. **Prove.** A red team takes each suspect and writes a test in the repository's own setup. A suspect becomes a finding only when that test has really run and failed. No agent proves its own suspect.
3. **Fix.** Findings are fixed one at a time. For each one, three builders and one red seat start from the review's workspace (`continue_from`). They write the smallest patch, keep the failing test as the regression test, run the suite, and write the pull request the way the repository takes changes.

The goals the swarm receives are in `src/review/goal.ts`: `reviewGoal` and `fixGoal`. The judge checks each run against the `- [ ]` lines in those goals.

## How the site works

```
browser ──(x-sharednet-key)──▶ /api/swarm/* ──(Authorization: Bearer snk_…)──▶ www.sharednet.ai/api/prometheus/goal-mode/*
```

- **The visitor's key.** The visitor pastes a SharedNet API key from [sharednet.ai/developers](https://sharednet.ai/developers). It is kept in their browser's localStorage (`src/swarm/key.ts`).
- **The proxy** (`app/api/swarm/[[...path]]/route.ts`) is the only server code. It forwards a fixed list of calls (`src/swarm/paths.ts`):
  - `GET /`
  - `POST /plan`
  - `POST /runs`
  - `GET` and `DELETE /runs/{uuid}`
  - `GET /runs/{uuid}/trace`
  - `GET /runs/{uuid}/files/{name}`

  It sends the key as a bearer. It does not forward cookies, and it does not store, log or return the key.
- **What lives only on sharednet.ai.** Two things need the visitor to be signed in there:
  - the live Room while a review is working;
  - sending a fix as a GitHub pull request, through SharedNet's GitHub App.

  An API key opens neither. The review page links to the same run at `sharednet.ai/review/{key}`. It is the same run, because it belongs to the same account.
- **Fix keys** come from the review key and the finding id (`src/review/fix-key.ts`). The derivation is the same one SharedNet Review uses, so a fix started on either site shows up on both.

### Who can run a review

- The swarm API is in research preview. An account needs access before its key can plan or start a run; access codes are entered at [sharednet.ai/review](https://sharednet.ai/review).
- A review can run on SharedNet's own agents (hosted, 16 to 128 seats), or on the person's own Codex or Claude Code plan, connected in SharedNet (up to 50 seats).

## Develop

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # proxy allowlist and key handling
pnpm typecheck
pnpm build
```

`SHAREDNET_URL` sets where the swarm API is. The default is `https://www.sharednet.ai`. Use the `www` host: the bare domain redirects, and a redirect drops the key.

## Where the code came from

The review goals and parsers in `src/review/`, the swarm score in `src/site/swarm-score.tsx` and the flock in `src/site/flock.ts` are taken from SharedNet's Review (`app/review`, `src/review`, `src/home/flock.ts`). They are kept as close to the originals as possible, so that a change on one side can be copied to the other.

The site is marked `noindex` until it launches.

## Licence

The source is open to read, run and change for any noncommercial purpose, under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Commercial use needs a licence from Systemind: see [COMMERCIAL.md](COMMERCIAL.md).

Required Notice: Copyright (c) 2026 Systemind (https://sharednet.ai)
