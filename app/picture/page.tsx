import type { Metadata } from "next";

import { tierOf } from "@/src/review/tiers";
import { SwarmMap } from "@/src/site/swarm-map";

export const metadata: Metadata = { title: "The swarm at work" };

/**
 * The repository map alone, with its tallies drawn inside it: what the README's picture is recorded
 * from, and a page to show the swarm on a screen. `?agents=` is one of the three sizes (32, 64, 128).
 */
export default async function Picture({ searchParams }: Readonly<{ searchParams: Promise<{ agents?: string }> }>) {
  const { agents } = await searchParams;
  return (
    <div className="rv-page dbs-picture">
      <SwarmMap agents={tierOf(Number(agents) || 128).agents} tallies={false} hud />
    </div>
  );
}
