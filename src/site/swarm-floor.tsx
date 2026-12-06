"use client";

import { useEffect, useRef, useState } from "react";

import { mountFloor, type FloorCounts } from "./floor";

/**
 * The floor and the tallies under it. The picture is an illustration of how a review's swarm works
 * (`floor.ts`), so the tallies are the picture's own and say so; a page that shows it beside a real
 * run leaves them out.
 */
export function SwarmFloor({ agents = 128, tallies = true }: Readonly<{ agents?: number; tallies?: boolean }>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [counts, setCounts] = useState<FloorCounts | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const floor = mountFloor(canvas.current, { agents, onCount: tallies ? setCounts : undefined, loopAt: tallies ? 9 : 0 });
    return () => floor.destroy();
  }, [agents, tallies]);

  return (
    <div className="dbs-floor">
      <canvas ref={canvas} role="img" aria-label={`${agents} agents at work: each at a laptop, a screen of code or a phone, running tests and sending each other messages`} />
      {tallies ? (
        <p className="dbs-floor-tally" aria-hidden="true">
          <span><b>{agents}</b> agents</span>
          <span><b>{counts ? counts.messages : 0}</b> messages</span>
          <span className="g"><b>{counts ? counts.suspects : 0}</b> suspects raised</span>
          <span className="r"><b>{counts ? counts.proved : 0}</b> proved by a failing test</span>
          <span><b>{counts ? counts.dismissed : 0}</b> dismissed</span>
        </p>
      ) : null}
    </div>
  );
}
