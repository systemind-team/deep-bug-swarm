import { afterEach, describe, expect, it, vi } from "vitest";

import { onGitHub } from "./public";

const API = "https://api.github.com/repos/northwind/vault";
const ROUTE = "/api/github/public?repo=northwind/vault";
/** What GitHub's API answers an address that has asked it sixty times this hour without signing in, whatever the repository. */
const LIMITED = () => Response.json({ message: "API rate limit exceeded for 125.227.82.72." }, { status: 403 });

/** GitHub's API and this site's route, each answering as given; every address asked is kept. */
function answering(api: () => Response, route: () => Response = () => { throw new Error("the route was not to be asked"); }) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    asked.push(url);
    return url === API ? api() : route();
  }));
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("whether GitHub has a public repository by this name", () => {
  it("takes GitHub's API at its word where it answers, and asks nothing else", async () => {
    let asked = answering(() => Response.json({ private: false }));
    expect(await onGitHub("northwind", "vault")).toBe(true);
    expect(asked).toEqual([API]);
    asked = answering(() => Response.json({ message: "Not Found" }, { status: 404 }));
    expect(await onGitHub("northwind", "vault")).toBe(false);
    expect(asked).toEqual([API]);
  });

  it("asks this site, which asks git, where the API has run out: a private repository is not taken for a public one", async () => {
    // On 2026-12-10 an office address had used its sixty, and a private repository went to the swarm, which cannot clone it.
    const asked = answering(LIMITED, () => Response.json({ public: false }));
    expect(await onGitHub("northwind", "vault")).toBe(false);
    expect(asked).toEqual([API, ROUTE]);
    answering(LIMITED, () => Response.json({ public: true }));
    expect(await onGitHub("northwind", "vault")).toBe(true);
    answering(() => { throw new TypeError("Failed to fetch"); }, () => Response.json({ public: false }));
    expect(await onGitHub("northwind", "vault")).toBe(false);
  });

  it("says nothing where git did not say either, or this site did not answer: the swarm finds out, as before", async () => {
    answering(LIMITED, () => Response.json({ public: null }));
    expect(await onGitHub("northwind", "vault")).toBeNull();
    answering(LIMITED, () => new Response("<html>An error occurred</html>", { status: 500 }));
    expect(await onGitHub("northwind", "vault")).toBeNull();
    answering(LIMITED, () => { throw new TypeError("Failed to fetch"); });
    expect(await onGitHub("northwind", "vault")).toBeNull();
  });
});
