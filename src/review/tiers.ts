/**
 * The four sizes of a review. Each is a swarm we configured: how many agents, how long it may run,
 * and how many tokens it may use. The person picks a size; nothing else about the team is theirs to set.
 *
 * `free` is how many reviews of that size an account is given. `open` is whether the size can be
 * started from this page today: 1,024 agents is opened account by account.
 *
 * 64 is the standard (SharedNet's docs/decisions/2026-12-10-the-standard-64.md, proposed). On the
 * person's own Claude Code it is 64 seats on Opus, 52 reading and raising suspects and 12 proving
 * them, for four hours: the most a person's own agents run (`OWN_MODELS`, `OWN_SEATS_MOST`). This
 * page asks for it only where SharedNet's own agents are not open to the account (`planFor`); where
 * they are, a review of 64 is SharedNet's hosted team.
 */
export type Tier = { agents: 16 | 64 | 128 | 1024; after: string; budget: string; free: number; open: boolean; for: string };

export const TIERS: readonly Tier[] = [
  { agents: 16, after: "2h", budget: "50M", free: 4, open: true, for: "A first pass on a library or a small service." },
  { agents: 64, after: "4h", budget: "200M", free: 1, open: true, for: "A whole product: every module gets several readers." },
  { agents: 128, after: "8h", budget: "500M", free: 1, open: true, for: "A large codebase, read line by line." },
  { agents: 1024, after: "24h", budget: "4B", free: 0, open: false, for: "A monorepo, or a release that cannot go wrong." },
];
export const DEFAULT_TIER = 16;
export const tierOf = (agents: number): Tier => TIERS.find((tier) => tier.agents === agents) ?? TIERS[0]!;
export const count = (agents: number): string => agents.toLocaleString("en-US");
