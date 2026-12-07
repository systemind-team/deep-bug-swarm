"use client";

import { useEffect, useState } from "react";

/**
 * Day or night. Day is how the site opens; a person who picks night keeps it in this browser.
 * The choice is an attribute on <html>, set before the first paint by the line in the page's head.
 */
export const THEME_CHANGED = "deep-bug-swarm:theme";
const STORE = "deep-bug-swarm:theme:v1";
export type Theme = "light" | "dark";

/** Run in the page's head, before anything is drawn. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(STORE)});document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`;

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light"), []);

  function flip() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { window.localStorage.setItem(STORE, next); } catch { /* It lasts for this page. */ }
    setTheme(next);
    window.dispatchEvent(new Event(THEME_CHANGED));
  }

  return (
    <button className="dbs-icon" type="button" onClick={flip} aria-label={theme === "dark" ? "Switch to the light theme" : "Switch to the dark theme"} title={theme === "dark" ? "Light" : "Dark"}>
      {theme === "dark" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" /></svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.2A8.2 8.2 0 0 1 9.8 4a8.2 8.2 0 1 0 10.2 10.2Z" /></svg>
      )}
    </button>
  );
}
