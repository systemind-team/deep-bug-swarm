import Link from "next/link";

import { SHAREDNET } from "@/src/swarm/api";

import { REPOSITORY } from "./links";
import { Mark } from "./mark";
import { ThemeToggle } from "./theme";

/** GitHub's mark, for the link to this site's own source. */
function GitHub() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 1.5a10.5 10.5 0 0 0-3.32 20.46c.53.1.72-.23.72-.5v-1.95c-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.54-1.17-1.54-.95-.65.07-.64.07-.64 1.06.07 1.61 1.08 1.61 1.08.94 1.6 2.46 1.14 3.06.87.1-.68.37-1.14.67-1.4-2.33-.27-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.27-.47-1.33.1-2.78 0 0 .88-.28 2.89 1.08a10 10 0 0 1 5.26 0c2-1.36 2.88-1.08 2.88-1.08.58 1.45.22 2.51.11 2.78.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.72.97.72 1.96v2.9c0 .28.19.6.72.5A10.5 10.5 0 0 0 12 1.5Z" />
    </svg>
  );
}

/** The bar on every page: the name, what it runs on, the sections, the theme, and the source. */
export function Bar({ review = false }: Readonly<{ review?: boolean }>) {
  return (
    <header className="rv-nav">
      {/* Two links side by side, never one inside the other: a browser splits nested links, and the page would not match what React drew. */}
      <span className="rv-brand">
        <Link href="/" aria-label="Deep Bug Swarm home" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <Mark />
          <b>Deep Bug Swarm</b>
        </Link>
        <small>on <a href={SHAREDNET} target="_blank" rel="noreferrer">SharedNet</a></small>
      </span>
      <nav aria-label="Deep Bug Swarm">
        {review ? null : <a href="#swarm">The swarm</a>}
        {review ? null : <a href="#sizes">Sizes</a>}
        {review ? null : <a href="#source">Run it yourself</a>}
        {review ? <Link className="btn ghost small" href="/">New review</Link> : null}
        <ThemeToggle />
        <a className="dbs-icon" href={REPOSITORY} target="_blank" rel="noreferrer" aria-label="Deep Bug Swarm's source on GitHub" title="Source on GitHub"><GitHub /></a>
      </nav>
    </header>
  );
}
