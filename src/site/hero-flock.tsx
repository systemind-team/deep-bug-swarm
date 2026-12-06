"use client";

import { useEffect, useRef, useState } from "react";

import { mountHeroFlock } from "./flock";

/**
 * The hero's flock: SharedNet's murmuration, where each bird steers by at most seven neighbours
 * and nothing leads. That is how a review's swarm works too, so it is the one picture the page needs.
 */
export function HeroFlock() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const flock = mountHeroFlock(canvas.current, { onCount: setCount });
    return () => flock.destroy();
  }, []);

  return (
    <>
      <canvas aria-hidden="true" ref={canvas} />
      <p className="dbs-hero-note" aria-hidden="true">
        {count === null ? null : <><b>{count.toLocaleString("en-US")}</b> birds<br /></>}
        each steers by seven neighbours
        <br />
        nothing leads
      </p>
    </>
  );
}
