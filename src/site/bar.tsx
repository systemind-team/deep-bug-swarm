import Link from "next/link";

import { SHAREDNET } from "@/src/swarm/api";

import { Mark } from "./mark";

/** The bar on every page: the name, what it runs on, and the way back to a new review. */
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
        {review ? null : <a href="#how">How it works</a>}
        {review ? null : <a href="#example">A finding</a>}
        {review ? <Link className="btn ghost small" href="/">New review</Link> : null}
      </nav>
    </header>
  );
}
