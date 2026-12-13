# Benchmark

How we measure whether a change to the review finds more real bugs and reports fewer false ones. The bench's code lives in SharedNet's own repository, which is private; this page describes the method fully enough to repeat it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="results-dark.svg">
  <img src="results-light.svg" alt="Known bugs found and findings judged real, by tool, on the dev set and the held-out set. The full numbers are in the tables below." width="900">
</picture>

## Two numbers

- **Known bugs found** (recall). Of the bugs a project's maintainers fixed after a given commit, how many a tool reports when it sees only that commit.
- **Findings judged real** (precision). Of what a tool reports, the share that is a real defect in the code it read.

A tool that reports everything scores well on the first and badly on the second. A tool that reports nothing scores nothing. Both are needed.

## Known bugs, by time travel

For each public repository:

1. Take the last commit on the default branch before 2026-11-01. Call it C.
2. Collect the fixes the maintainers merged after C, up to 2026-12-12.
3. Keep a fix as a known bug only when the lines it changes already existed at C (`git blame`), when it changes or adds a test, and when a model screening it calls it a real defect rather than a feature or a refactor. At most 45 per repository.

12 repositories, 394 known bugs. At most 13 of them (2 of vfox's 40) are fixes we sent upstream after earlier swarm reviews of those repositories; they are kept, like any other maintainer-merged fix.

## No peeking

- The swarm fetches only C and one year of history before it, not the repository as it is today.
- Its search for earlier reports of a bug is limited to issues and pull requests created before C.
- Web search is off on the dev set.

## Scoring

- **Recall.** For each known bug, candidate findings are picked by file, function and directory, and a model judge decides whether a candidate describes the same defect. A known bug counts as found when one finding matches.
- **Precision.** A model reads the code at C and labels a finding real, wrong, intended behaviour, unreachable, not a vulnerability, not shipped, or trivial. It labels every security finding, every high-severity finding and 8 more at random per run. Precision is real over labelled.
- **The judge was checked against people.** On 36 findings labelled by hand, it agreed on 34.
- **"High" security judged wrong.** Of the findings a tool rated high or critical and security, how many the judge labelled anything but real.

## The sets

- **Dev**, used while designing the review: [helmfile](https://github.com/helmfile/helmfile), [ioredis](https://github.com/redis/ioredis), [PHPMailer](https://github.com/PHPMailer/PHPMailer), [mycli](https://github.com/dbcli/mycli), [Radicale](https://github.com/Kozea/Radicale), [fluentd](https://github.com/fluent/fluentd), [rust-sdk](https://github.com/modelcontextprotocol/rust-sdk), [cc-connect](https://github.com/chenhg5/cc-connect).
- **Held-out**, never looked at while designing: [vfox](https://github.com/version-fox/vfox), [mnemosyne](https://github.com/mnemosyne-oss/mnemosyne), [goclaw](https://github.com/nextlevelbuilder/goclaw), [nginx-ui](https://github.com/0xJacky/nginx-ui).

## The tools

- **Deep Bug Swarm, this version.** The goal SharedNet Review has run since 2026-12-12, which [`src/review/goal.ts`](../../src/review/goal.ts) now sends. On dev, 16 agents, all gpt-6-luna, with the smallest size's limits (2 hours, 50M tokens). On held-out, SharedNet's production hosted 16-agent team, the one `POST /api/prometheus/goal-mode/plan` returns for `"hosted": true, "size": 16`.
- **Earlier versions of this swarm.** The same teams with the goal this repository sent on 2026-12-10, and with SharedNet Review's goal before 2026-12-12.
- **Single agent.** One gpt-6-luna Codex agent given the same goal.
- **Semgrep CE** 1.189, with the `p/default` rules.
- **OpenAI Codex Security** CLI 0.13.0, a whole-repository security scan. On gpt-6-sol, OpenAI's cyber-risk filter refused the scan (it needs Trusted Access for Cyber), so it ran on gpt-6-luna, and on one repository per set.

## Results

Time, tokens and cost are medians per run, at list prices. Every row is one run per repository.

### Dev set

<!-- table:dev -->
| | Ran on | Known bugs found | Findings | Judged real | "High" security judged wrong | Time | Tokens | Cost |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Deep Bug Swarm, this version** | 7 of 8 repositories | 10%&nbsp;(18/174) | 83 | 79%&nbsp;(46/58) | 0/1 | 28&nbsp;min | 5.4M | $1.83 |
| Deep Bug Swarm, goal of 12-10 | 4 of 8 repositories | 7%&nbsp;(6/88) | 69 | 60%&nbsp;(28/47) | 0/0 | 30&nbsp;min | 4.5M | $1.76 |
| SharedNet Review, goal before 12-12 | 6 of 8 repositories | 9%&nbsp;(13/140) | 165 | 59%&nbsp;(48/81) | 8/9 | 36&nbsp;min | 6.0M | $2.40 |
| Single agent, gpt-6-luna | 4 of 8 repositories | 1%&nbsp;(1/88) | 7 | 57%&nbsp;(4/7) | 0/0 | 12&nbsp;min | 0.1M | $0.04 |
| Semgrep CE, p/default rules | 4 of 8 repositories | 0%&nbsp;(0/88) | 91 | 7%&nbsp;(5/74) | 17/17 | <1&nbsp;min | 0 | $0.00 |
| OpenAI Codex Security, gpt-6-luna | ioredis only | 0%&nbsp;(0/13) | 8 | 25%&nbsp;(2/8) | 4/4 | 47&nbsp;min | 3.3M | $0.95 |
<!-- /table:dev -->

On the same 6 repositories, this version against SharedNet Review's goal before 2026-12-12:

| | This version | Goal before 2026-12-12 |
| --- | ---: | ---: |
| Known bugs found | 15/140 | 13/140 |
| Findings | 67 | 165 |
| Judged real | 88%&nbsp;(44/50), 95% interval 76–94% | 59%&nbsp;(48/81), 48–69% |
| "High" security judged wrong | 0/1 | 8/9 |
| Median cost per run | $1.83 | $2.40 |

### Held-out set

<!-- table:held-out -->
| | Ran on | Known bugs found | Findings | Judged real | "High" security judged wrong | Time | Tokens | Cost |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Deep Bug Swarm, this version** | vfox only | 30%&nbsp;(12/40) | 38 | 92%&nbsp;(11/12) | 1/3 | 31&nbsp;min | 11.3M | $48.19 |
| SharedNet Review, goal before 12-12 | vfox only | 23%&nbsp;(9/40) | 38 | 73%&nbsp;(11/15) | 4/6 | 22&nbsp;min | 6.2M | $25.95 |
| Single agent, gpt-6-luna | 3 of 4 repositories | 0%&nbsp;(0/130) | 5 | 60%&nbsp;(3/5) | 0/1 | 6&nbsp;min | 0.1M | $0.04 |
| Semgrep CE, p/default rules | 4 of 4 repositories | 1%&nbsp;(1/175) | 792 | 3%&nbsp;(3/100) | 28/29 | <1&nbsp;min | 0 | $0.00 |
| OpenAI Codex Security, gpt-6-luna | nginx-ui only | 7%&nbsp;(3/45) | 12 | 67%&nbsp;(8/12) | 2/5 | 48&nbsp;min | 5.3M | $1.83 |
<!-- /table:held-out -->

## What these numbers do not show

- **One run per repository.** Runs of the same team on the same repository differ.
- **The held-out comparison of swarms is one repository**, vfox.
- **Rows ran on different repositories.** The "Ran on" column says which; the paired table above is the like-for-like comparison on dev.
- **"Real" is a model's judgement**, checked against people on 36 findings (34 agreed).
- **Codex Security ran on a smaller model**, and on one repository per set, so its rows say little about it at its best.
- **Cost moved both ways.** On dev this version was cheaper per run than the earlier goal ($1.83 against $2.40). On the held-out pair it cost more ($48.19 against $25.95): it read more (11.3M tokens against 6.2M), on a production team with dearer models than the dev team.
- **Recall is still low.** This version found 10% of the dev set's known bugs. Most maintainer fixes are correctness bugs that a reader has to stumble on, not patterns a rule can match.

## Adding a tool

Run it on the same commits, score it the same way, add a row to [`results.json`](results.json), and run:

```bash
node docs/benchmark/chart.mjs
```

It rewrites `results-light.svg`, `results-dark.svg` and the two tables above.
