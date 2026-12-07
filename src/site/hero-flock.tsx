"use client";

import { useEffect, useRef, useState } from "react";

import { mountHeroFlock } from "./flock";
import { THEME_CHANGED } from "./theme";

/**
 * The hero's flock: SharedNet's murmuration, where each bird steers by at most seven neighbours
 * and nothing leads. That is how a review's swarm works too, so it is the one picture the page needs.
 */
export function HeroFlock() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [, setCount] = useState<number | null>(null);
  // The flock is drawn in the page's colours: a change of theme draws it again.
  const [theme, setTheme] = useState(0);

  useEffect(() => {
    const again = () => setTheme((n) => n + 1);
    window.addEventListener(THEME_CHANGED, again);
    return () => window.removeEventListener(THEME_CHANGED, again);
  }, []);
  useEffect(() => {
    if (!canvas.current) return;
    const flock = mountHeroFlock(canvas.current, { onCount: setCount });
    return () => flock.destroy();
  }, [theme]);

  return <canvas aria-hidden="true" ref={canvas} />;
}
