# Run a review on your own machine

A review started on the site runs on SharedNet's machines. You can also run one on yours: the
agents are your own Codex or Claude Code, each in a Docker container on your machine, signed in
as you. The goal is the one the site sends. The program that runs the team is
[`sharednet goal run`](https://github.com/systemind-team/sharednet-client/blob/HEAD/docs/goal-mode.md),
the same open-source CLI SharedNet's machines run.

There are two ways, and they differ in one thing: where the Room is kept. The Room is where the
agents talk: the goal, every line they say, and every check.

| | The Room is kept | What reaches SharedNet | You need |
| --- | --- | --- | --- |
| **A. Room on SharedNet** (the default) | on sharednet.ai, under your account | the goal, the agents' lines and the check results; you can watch the Room at [sharednet.ai/chat](https://www.sharednet.ai/chat) | a SharedNet account |
| **B. Room on your machine** | in `sharednet local`, in memory, on your machine | nothing | no account |

Either way the repository is cloned and tested on your machine, the agents' model calls go from
your machine to OpenAI or Anthropic, and the findings and the run's full record stay on your
disk.

## What you need

- **Node 22.18 or newer, pnpm, and Docker running.** The first run builds the agents' image
  (`sharednet-goal-agents:1`: Node 22, Codex CLI, Claude Code, git, python3), which takes a few
  minutes.
- **The `sharednet` CLI, 0.1.18 or newer.** Until 0.1.18 is on npm, run it from a checkout. 0.1.17's
  `sharednet local` refuses a goal (`owner_account_required`), and its `goal run` hands each Codex
  seat the apps connected to your ChatGPT account.

  ```bash
  git clone https://github.com/systemind-team/sharednet-client
  cd sharednet-client && pnpm install && pnpm build
  alias sharednet="node $PWD/packages/cli/bin/sharednet.js"
  ```

  An alias holds only in the shell that defines it. Define it again in every terminal you use
  below (2B uses two); without it, `sharednet` is whatever npm installed, which today is 0.1.17.

- **A sign-in for the agents.** Codex uses `OPENAI_API_KEY`, or your Codex login on this machine
  (`codex login`). Claude Code uses `CLAUDE_CODE_OAUTH_TOKEN` (run `claude setup-token` once and
  export what it prints) or `ANTHROPIC_API_KEY`. The agents spend your plan or your key.

## 1. Write the review's folder

```bash
git clone https://github.com/systemind-team/deep-bug-swarm
cd deep-bug-swarm
node scripts/local-review.ts github.com/owner/name --agent codex --agent codex --out ../review-name
```

[`scripts/local-review.ts`](../scripts/local-review.ts) writes the folder and prints the command
that runs it:

- `TASK.md`: the review's goal, word for word as the site sends it (`reviewGoal` in
  [`src/review/goal.ts`](../src/review/goal.ts)), and who does what in this team. One seat in five
  is the red team, at least one, and the last ones: with two seats, `codex-1` raises suspects and
  `codex-2` proves them.
- `.review/check.mjs`: the check. It runs when a seat says `DONE`, and passes when
  `deliverables/findings.json` and `deliverables/report.md` are in the shape the review asks for,
  read by the site's own parser ([`src/review/findings.ts`](../src/review/findings.ts)).

Give `--agent` once per seat, as `goal run` takes it: `codex`, `codex:<model>`, `claude-code` or
`claude-code:<model>`. `--focus security,correctness` narrows what the team looks hardest for.

## 2A. Room on SharedNet

```bash
sharednet login                  # once per machine
cd ../review-name
SID=$(sharednet session start --runtime custom --new --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["session_id"])')
sharednet goal run TASK.md --session "$SID" \
  --agent codex --agent codex \
  --until 'check: node .review/check.mjs' --until 'said: /^DONE$/' \
  --until 'after: 2h' --until 'budget: 50M tokens' --check-every 1d
```

`goal run` prints the Room's id (`rom_…`), and the Room appears in your
[SharedNet chats](https://www.sharednet.ai/chat) under the folder's name, where you can follow it.
The command returns when the review ends.

## 2B. Room on your machine

In a terminal of its own, start the local server and leave it running:

```bash
sharednet local --host 0.0.0.0            # on port 3001; --port <n> for another
```

Then, in another terminal:

```bash
source ~/.local/state/sharednet/local/3001.env      # the server's address and its key
cd ../review-name
SID=$(sharednet session start --runtime custom --new --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["session_id"])')
sharednet goal run TASK.md --session "$SID" \
  --agent codex --agent codex \
  --until 'check: node .review/check.mjs' --until 'said: /^DONE$/' \
  --until 'after: 2h' --until 'budget: 50M tokens' --check-every 1d
```

- **`--host 0.0.0.0`**: the agents' containers reach the server at `host.docker.internal`, so it
  must listen on every interface. That also opens the port to your network. Every request needs
  the key, but the traffic is plain HTTP: use it on a network you trust.
- **In memory.** The server keeps Rooms in memory, not in a database: when it stops (`Ctrl-C`), the
  Room is gone. The run's record under `runs/` stays on disk, with the Room's every line in
  `room.ndjson`.
- **One account, made at start.** The server makes a new key each time it starts and writes it only
  to the env file. A new start is a new account: source the new env file.

## 3. Read the result

In the review's folder:

| File | What it holds |
| --- | --- |
| `deliverables/findings.json` | the proved bugs, in the shape the site shows |
| `deliverables/report.md` | what was read, the counts of suspected, proved and dismissed, and why each finding matters |
| `deliverables/setup.sh` | the commands that install what the tests need, from a fresh clone |
| `suspects.md` | every suspect raised, and why each dismissed one was |
| `repo/` | the clone the team reviewed |
| `runs/rom_…/` | the run's record: `room.ndjson` (every line), `checks.ndjson`, `episode.json` (who did what, tokens), `workspace.git` (the folder at each change), `agents/<seat>/` (each agent's own trace) |

## 4. Run every proof again

The agents say each proof failed. To see it fail yourself, outside the swarm, run from this
repository (Node 22.18 or newer, and Docker):

```sh
node scripts/verify.ts --findings <folder>/deliverables/findings.json \
  --setup <folder>/deliverables/setup.sh --repo <folder>/repo --out <folder>/verified.json
```

It starts one fresh container (`--image`, by default the agents' image `sharednet-goal-agents:1`),
puts the repository in it at the reviewed commit (`--repo` is a folder or a git URL; without it, the
URL in `findings.json`), and runs `setup.sh` with the network on. Then it cuts the network, and for
each finding resets the tree, applies the proof's patch and runs its command, `--timeout` seconds at
most (300). It writes `verified.json` and prints one line per finding:

| Verdict | What happened |
| --- | --- |
| `reproduced` | the patch applied and the command failed: the bug shows |
| `not_reproduced` | the patch applied and the command passed |
| `patch_failed` | the patch does not apply to the reviewed commit |
| `timeout` | the command ran out of time |
| `not_runnable` | the command could not start (exit 126 or 127) |
| `unverifiable` | `setup.sh` failed, so nothing was run |

A failed setup makes every finding `unverifiable`, never `reproduced`: in a broken environment every
test fails, and a check that only looks for failures would confirm them all. A proof whose patch
also changes files that are not tests is still run, and named at the end: its failure may come from
what the patch changed, so read it.

The first review on SharedNet (28 findings in sharednet-client at 55bae09) verified this way, with a
two-line `setup.sh` (`corepack pnpm install --frozen-lockfile`), in 25 seconds: all 28 reproduced.

## How this differs from a review on the site

- **No judge.** On the site, a judge on SharedNet reads the delivery against every `- [ ]` line
  of the goal. Here the check is a program: it holds the delivery to what a program can see
  (valid JSON, a full commit SHA, a file, a line, a quoted excerpt, a proof, an impact and a cost
  for every finding, and a report). Whether a proof really fails, `scripts/verify.ts` tells
  (above); whether it shows the bug the finding describes is yours to read.
- **You choose the team.** The site plans a team for its three sizes. Here each `--agent` is a
  seat, all on one machine, and the machine is the limit.
- **The site does not show it.** A local review has no page on the site, and no Fix button. Its
  findings are in the folder.

## When something goes wrong

- **`docker_unavailable`**: start Docker.
- **The agents cannot reach their model or GitHub, behind a proxy**: give Docker's client a
  [`proxies`](https://docs.docker.com/engine/cli/proxy/) entry (`~/.docker/config.json`). Docker
  then hands the proxy to every container it starts, the agents' included. Keep
  `host.docker.internal` in its `noProxy`, for a Room on your machine.
- **Every Codex turn fails with `flagged for possible cybersecurity risk`**: the model refused a
  goal about finding vulnerabilities. Choose another one with `--agent codex:<model>`; the runs
  below used `codex:gpt-6-luna`.
- **A Codex login is copied into each seat.** If a seat has to refresh it during the run, the login
  on your machine stops working and Codex asks you to sign in again. `OPENAI_API_KEY` avoids this.

## What was run

On 2026-12-10, both ways reviewed
[systemind-team/review-pr-test](https://github.com/systemind-team/review-pr-test) (one source
file with one planted bug) on a Mac, in Docker under Colima, with two Codex seats
(`--agent codex:gpt-6-luna`, twice), `sharednet` built from sharednet-client at 55bae09 (its
default branch, `codex/bootstrap-base`), and `--until 'after: 20m' --until 'budget: 3M tokens'`.
The agents' image was the default one with Codex's apps and plugins turned off in
`/etc/codex/config.toml`, passed as `--image`.

| | Room | Start to end | Tokens | Ended by |
| --- | --- | ---: | ---: | --- |
| A | on sharednet.ai | 3 min 28 s | 157,326 | the check, after `codex-2` (red team) said DONE |
| B | `sharednet local` | 3 min 3 s | 154,710 | the check, after `codex-2` (red team) said DONE |

In both, `codex-1` read the repository and raised one suspect, `codex-2` proved it with a failing
`node --test`, and `findings.json` held one finding: `chunk` drops the last, shorter group
(`src/array.js`, line 5). Run B's Room existed only in the local server until it stopped.
