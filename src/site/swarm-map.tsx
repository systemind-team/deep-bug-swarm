"use client";

import { useEffect, useRef, useState } from "react";

import { count, TIERS } from "@/src/review/tiers";

import { mountRepoMap, type MapCounts } from "./repo-map";
import { THEME_CHANGED } from "./theme";

/**
 * The repository map and the tallies under it. The picture is an illustration of how a review's
 * swarm works (`repo-map.ts`), so the tallies are the picture's own and say so; a page that shows
 * it beside a real run leaves them out. With `sizes`, the person may see each size of swarm.
 */
export function SwarmMap({ agents = 128, tallies = true, sizes = false, hud = false }: Readonly<{ agents?: number; tallies?: boolean; sizes?: boolean; hud?: boolean }>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [counts, setCounts] = useState<MapCounts | null>(null);
  const [size, setSize] = useState(agents);
  // The picture is drawn in the page's colours: a change of theme draws it again.
  const [theme, setTheme] = useState(0);

  useEffect(() => {
    const again = () => setTheme((n) => n + 1);
    window.addEventListener(THEME_CHANGED, again);
    return () => window.removeEventListener(THEME_CHANGED, again);
  }, []);
  useEffect(() => setSize(agents), [agents]);
  useEffect(() => {
    if (!canvas.current) return;
    const map = mountRepoMap(canvas.current, { agents: size, onCount: tallies ? setCounts : undefined, hud });
    return () => map.destroy();
  }, [size, tallies, theme, hud]);

  const read = counts ? Math.floor((counts.read / Math.max(1, counts.lines)) * 100) : 0;
  return (
    <div className="dbs-map">
      {sizes ? (
        <div className="dbs-map-sizes">
          <span className="seg" role="group" aria-label="Agents in the picture">
            {TIERS.map((tier) => <button key={tier.agents} type="button" aria-pressed={size === tier.agents} onClick={() => setSize(tier.agents)}>{count(tier.agents)}</button>)}
          </span>
          <span>agents on one repository</span>
        </div>
      ) : null}
      <canvas ref={canvas} role="img" aria-label={`${count(size)} agents in one repository: each reads its own stretch of a file, a doubted line turns gold, a red-team agent runs a test on it, a failing test turns it red, and a fix that passes turns it green`} />
      {tallies ? (
        <p className="dbs-map-tally" aria-hidden="true">
          <span><b>{count(size)}</b> agents</span>
          <span><b>{read}%</b> of the lines read</span>
          <span className="g"><b>{counts ? counts.suspects : 0}</b> suspects raised</span>
          <span className="r"><b>{counts ? counts.proved : 0}</b> proved by a failing test</span>
          <span><b>{counts ? counts.dismissed : 0}</b> dismissed</span>
          <span className="o"><b>{counts ? counts.fixed : 0}</b> fixed</span>
        </p>
      ) : null}
    </div>
  );
}
