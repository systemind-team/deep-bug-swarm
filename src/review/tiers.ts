/**
 * The three sizes of a review: medium, high and pro. Each is a swarm we configured: how many agents,
 * how long it may run, and how many tokens it may use. The person picks a size; nothing else about
 * the team is theirs to set.
 *
 * `free` is how many reviews of that size an account is given. `open` is whether the size can be
 * started from this page today. `upTo` is the size of repository it is meant for, in lines of tracked
 * text: what `recommendTier` goes by.
 */
export type TierName = "medium" | "high" | "pro";
export type Tier = { name: TierName; agents: 32 | 64 | 128; after: string; budget: string; free: number; open: boolean; upTo: number; for: string };

export const TIERS: readonly Tier[] = [
  { name: "medium", agents: 32, after: "3h", budget: "100M", free: 2, open: true, upTo: 30_000, for: "A library or a service: every module read, every suspect tried." },
  { name: "high", agents: 64, after: "4h", budget: "200M", free: 1, open: true, upTo: 300_000, for: "A whole product: every module gets several readers." },
  { name: "pro", agents: 128, after: "8h", budget: "500M", free: 1, open: true, upTo: Number.POSITIVE_INFINITY, for: "A large codebase, read line by line." },
];
export const TIER_NAMES: readonly TierName[] = TIERS.map((tier) => tier.name);
export const DEFAULT_TIER = 32;
export const tierOf = (agents: number): Tier => TIERS.find((tier) => tier.agents === agents) ?? TIERS[0]!;
/** A size by its name or its number of agents, as a person types it: `high`, `64`. Null for anything else. */
export const tierNamed = (text: string): Tier | null => TIERS.find((tier) => tier.name === text.trim().toLowerCase() || String(tier.agents) === text.trim()) ?? null;
/** The smallest size meant for a repository of this many lines. */
export const recommendTier = (lines: number): Tier => TIERS.find((tier) => lines <= tier.upTo) ?? TIERS.at(-1)!;
export const count = (agents: number): string => agents.toLocaleString("en-US");
export const tierTitle = (tier: Pick<Tier, "name">): string => `${tier.name[0]!.toUpperCase()}${tier.name.slice(1)}`;
/** A size as the page and the command line name it: `Medium · 32`. */
export const tierLabel = (tier: Pick<Tier, "name" | "agents">): string => `${tierTitle(tier)} · ${count(tier.agents)}`;
