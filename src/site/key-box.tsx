"use client";

import { useEffect, useState, type FormEvent } from "react";

import { forgetKey, KEYS_PAGE, masked, readKey, saveKey } from "@/src/swarm/key";

/** The key the page holds now, and every change to it, from this tab or another. */
export function useKey(): string | null | undefined {
  const [key, setKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const read = () => setKey(readKey());
    read();
    window.addEventListener("deep-bug-swarm:key", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("deep-bug-swarm:key", read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return key;
}

/**
 * Where a person gives this page their SharedNet API key, or sees which one it holds. The key is
 * theirs: a review runs on their SharedNet account, and nothing here can start one without it.
 */
export function KeyBox({ keyHeld, refused }: Readonly<{ keyHeld: string | null | undefined; refused?: string | null }>) {
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveKey(text)) {
      setText("");
      setBad(false);
    } else setBad(true);
  }

  if (keyHeld === undefined) return null;
  if (keyHeld) {
    return (
      <section className="dbs-key" aria-label="SharedNet key">
        <div className="who">
          <span>Running on your SharedNet account, key <b>{masked(keyHeld)}</b></span>
          <button className="rv-link" type="button" onClick={forgetKey}>Forget this key</button>
        </div>
        {refused ? <p className="rv-note bad" role="alert">{refused}</p> : null}
      </section>
    );
  }
  return (
    <form className="dbs-key" onSubmit={save} aria-label="SharedNet key">
      <p>
        Reviews run on your own SharedNet account. Paste an API key from{" "}
        <a className="rv-link" href={KEYS_PAGE} target="_blank" rel="noreferrer">sharednet.ai/developers</a>. It stays in this browser; each call passes through this site to SharedNet and is not stored.
      </p>
      <div className="row">
        <input type="password" autoComplete="off" spellCheck={false} placeholder="snk_…" aria-label="SharedNet API key" value={text} onChange={(event) => setText(event.target.value)} />
        <button className="btn ghost" type="submit" disabled={!text.trim()}>Use this key</button>
      </div>
      {bad ? <p className="rv-note bad" role="alert">That is not a SharedNet API key. It starts with snk_.</p> : null}
    </form>
  );
}
