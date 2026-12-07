"use client";

import { useEffect, useState, type FormEvent } from "react";

import { forgetKey, KEYS_PAGE, masked, saveKey } from "@/src/swarm/key";
import { CHANGED, readWho, signInUrl, signOut, type Who } from "@/src/swarm/who";

/** Who this browser is to SharedNet now, and every change to it, from this tab or another. Undefined until the page has looked. */
export function useWho(): Who | undefined {
  const [who, setWho] = useState<Who | undefined>(undefined);
  useEffect(() => {
    const read = () => setWho(readWho());
    read();
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", read);
    window.addEventListener("focus", read);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", read);
      window.removeEventListener("focus", read);
    };
  }, []);
  return who;
}

/**
 * Where a person signs in. A review runs on their own SharedNet account, so nothing starts before
 * this. Signing in with SharedNet is the way; an API key is there for a person who runs this site
 * themselves, or would sooner not sign in.
 */
export function SignIn({ next, why }: Readonly<{ next: string; why?: string }>) {
  const [withKey, setWithKey] = useState(false);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveKey(text)) {
      setText("");
      setBad(false);
    } else setBad(true);
  }

  return (
    <section className="dbs-signin" aria-label="Sign in">
      <p>{why ?? "A review runs on your SharedNet account. Sign in to start it."}</p>
      <div className="row">
        <a className="btn primary" href={signInUrl(next)}>Sign in with SharedNet</a>
        <button className="rv-link" type="button" onClick={() => setWithKey((shown) => !shown)}>{withKey ? "Hide the API key" : "Use an API key instead"}</button>
      </div>
      {withKey ? (
        <form onSubmit={save}>
          <div className="row">
            <input type="password" autoComplete="off" spellCheck={false} placeholder="snk_…" aria-label="SharedNet API key" value={text} onChange={(event) => setText(event.target.value)} />
            <button className="btn ghost" type="submit" disabled={!text.trim()}>Use this key</button>
          </div>
          <p className="fine">
            A key from <a className="rv-link" href={KEYS_PAGE} target="_blank" rel="noreferrer">sharednet.ai/developers</a>. It stays in this browser; each call passes through this site to SharedNet and is not stored.
          </p>
          {bad ? <p className="rv-note bad" role="alert">That is not a SharedNet API key. It starts with snk_.</p> : null}
        </form>
      ) : null}
    </section>
  );
}

/** One quiet line saying whose account reviews run on, and the way out of it. */
export function SignedIn({ who }: Readonly<{ who: NonNullable<Who> }>) {
  return (
    <p className="dbs-who">
      {who.by === "key" ? <>Running on your SharedNet account, key <b>{masked(who.key)}</b></> : <>Signed in with SharedNet</>}
      <button className="rv-link" type="button" onClick={() => (who.by === "key" ? forgetKey() : void signOut())}>{who.by === "key" ? "Forget this key" : "Sign out"}</button>
    </p>
  );
}
