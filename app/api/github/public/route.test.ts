import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "./route";

const ask = (repo: string) => GET(new Request(`https://bugs.example/api/github/public?repo=${encodeURIComponent(repo)}`, { headers: { cookie: "dbs_at=tok" } }));
/** Git, answering with this status; every request is kept. */
function git(status: number) {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(status === 200 ? "001e# service=git-upload-pack\n" : "", { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

afterEach(() => vi.unstubAllGlobals());

describe("whether anyone may clone a repository, asked of git", () => {
  it("asks git's info/refs with no credential: 200 is anyone, 401 a private repository or none", async () => {
    const open = git(200);
    const answer = await ask("github.com/northwind/ledger-api");
    expect(await answer.json()).toEqual({ public: true });
    expect(answer.headers.get("cache-control")).toBe("no-store");
    const [url, init] = open.mock.calls[0]!;
    expect(url).toBe("https://github.com/northwind/ledger-api.git/info/refs?service=git-upload-pack");
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
    expect(new Headers(init?.headers).get("cookie")).toBeNull();
    git(401);
    expect(await (await ask("northwind/vault")).json()).toEqual({ public: false });
  });

  it("says nothing where git said neither or could not be reached, so a public repository is not taken for a private one", async () => {
    for (const status of [403, 404, 429, 500, 503]) {
      git(status);
      expect(await (await ask("northwind/ledger-api")).json()).toEqual({ public: null });
    }
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fetch failed"); }));
    expect(await (await ask("northwind/ledger-api")).json()).toEqual({ public: null });
  });

  it("asks nothing for what is not a GitHub repository", async () => {
    const fetch = git(200);
    for (const repo of ["", "northwind", "gitlab.com/northwind/vault", "northwind/../vault"]) expect((await ask(repo)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
});
