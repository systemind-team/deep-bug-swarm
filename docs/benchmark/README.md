# Benchmark

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="results-dark.svg">
  <img src="results-light.svg" alt="Hidden bugs fixed on SWE-sweep, out of 58: SharedNet swarm 37, Codex single agent 27 (mean of 28 and 26), astra-max 17, sol-5-6-xhigh 7, fable-max 4, opus-5-5-xhigh 4." width="900">
</picture>

## What is measured

[SWE-sweep](https://github.com/facebookresearch/swe-sweep) is a public benchmark of finding and fixing real bugs across whole repositories. Each task is one repository with bugs hidden in it. The agents get the repository with the network off and must find and fix as many as they can. The score is the number of hidden bugs fixed, counted by the benchmark's own evaluator (`sweep eval`); a repository where a test that passed before now fails scores 0.

## The repositories

Every row ran the same three tasks, 58 hidden bugs in all:

| Task | Repository | Hidden bugs |
| --- | --- | ---: |
| go-git | [go-git/go-git](https://github.com/go-git/go-git) | 23 |
| jerryscript | [jerryscript-project/jerryscript](https://github.com/jerryscript-project/jerryscript) | 15 |
| jest | [jestjs/jest](https://github.com/jestjs/jest) | 20 |

They are 3 of the benchmark's 100 tasks, picked from the ones where the leaderboard's entries spent the most, not at random.

## Results

<!-- table -->
| | [go-git](https://github.com/go-git/go-git) /23 | [jerryscript](https://github.com/jerryscript-project/jerryscript) /15 | [jest](https://github.com/jestjs/jest) /20 | Total /58 | Cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| **SharedNet swarm, 12 agents, gpt-6.2-astra** | 16 | 10 | 11 | **37** | $679 |
| Codex, one agent, gpt-6.2-astra | 13 | 8 | 7 | 28, then 26 | $129 |
| astra-max, leaderboard | 10 | 3 | 4 | 17 | $269 |
| sol-5-6-xhigh, leaderboard | 5 | 0 | 2 | 7 | $543 |
| fable-max, leaderboard | 2 | 2 | 0 | 4 | $141 |
| opus-5-5-xhigh, leaderboard | 1 | 3 | 0 | 4 | $96 |
<!-- /table -->

- **SharedNet swarm**, the runtime Deep Bug Swarm runs on: 12 Codex agents on gpt-6.2-astra in one Room, with the default harness, for 60 minutes per repository. Run 2026-12-12.
- **Codex, one agent**: the same model, up to 2 hours per repository, run twice (2026-12-11 and 12-12).
- **Leaderboard entries**: astra-max, the leaderboard's best on these three tasks, and the highest settings of the sol, Fable and Opus models, as published on the SWE-sweep leaderboard (mini-SWE-agent), read on 2026-11-27.
- **Cost** is each run's tokens at list price.

## What these numbers do not show

- **One run per row**, except the single Codex agent (two). Runs of the same team differ by about 1.5 bugs per repository, about 3.7 over the three.
- **Scored on our machines** with the benchmark's evaluator, not submitted to the leaderboard.
- **The leaderboard entries use another harness** (mini-SWE-agent); our rows use Codex. The like-for-like comparison is the swarm against one Codex agent on the same model: 37 against 27.
- **The swarm costs more**: $679 against $129 for one agent.
- **On jerryscript the model provider refused part of the turns** as a safety precaution, more in some runs than others, so that repository's counts are the least reliable.

## Not measured yet

- Codex, one agent, on gpt-6.3-astra.
- Claude Fable 5.2 in Claude Code. The run stopped at its subscription's usage limit and has no usable result.
- Devin.

## Adding a row

Run it on the same three tasks, score it with `sweep eval`, add a row to [`results.json`](results.json), and run:

```bash
node docs/benchmark/chart.mjs
```

It rewrites `results-light.svg`, `results-dark.svg` and the table above.
