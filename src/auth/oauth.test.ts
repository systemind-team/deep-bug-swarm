import { describe, expect, it } from "vitest";

import { clientDocument, clientId, cookie, safeNext, signedIn, signedOut, siteOrigin } from "./oauth";

describe("signing in with SharedNet", () => {
  it("is known by the address of its own client document, and comes back to its own callback", () => {
    const doc = clientDocument("https://bugs.example");
    expect(doc.client_id).toBe("https://bugs.example/oauth/client.json");
    expect(doc.client_id).toBe(clientId("https://bugs.example"));
    expect(doc.redirect_uris).toEqual(["https://bugs.example/auth/callback"]);
    expect(doc.token_endpoint_auth_method).toBe("none");
    expect(doc.client_name).toBe("Deep Bug Swarm");
  });

  it("takes its own address from the request, as the proxy in front of it gives it", () => {
    expect(siteOrigin(new Request("http://10.0.0.5:3000/auth/start", { headers: { "x-forwarded-host": "bugs.example", "x-forwarded-proto": "https" } }))).toBe("https://bugs.example");
    expect(siteOrigin(new Request("http://localhost:3000/auth/start"))).toBe("http://localhost:3000");
  });

  it("returns only to a path of this site", () => {
    expect(safeNext("/r/0b6f3c2a-1d2e-4f3a-9b4c-5d6e7f8a9b0c")).toBe("/r/0b6f3c2a-1d2e-4f3a-9b4c-5d6e7f8a9b0c");
    expect(safeNext("/?start=1")).toBe("/?start=1");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "javascript:alert(1)", null, ""]) expect(safeNext(bad)).toBe("/");
  });

  it("keeps the tokens where a page's script cannot read them, and leaves a mark it can", () => {
    const cookies = signedIn("https://bugs.example", { access: "a.b", refresh: "r", seconds: 3600 });
    const [access, refresh, mark] = cookies;
    expect(access).toMatch(/^dbs_at=a\.b; Path=\/; Max-Age=3570; SameSite=Lax; HttpOnly; Secure$/);
    expect(refresh).toContain("HttpOnly; Secure");
    expect(mark).toMatch(/^dbs_in=1; /);
    expect(mark).not.toContain("HttpOnly");
    for (const gone of signedOut("https://bugs.example")) expect(gone).toContain("Max-Age=0");
  });

  it("reads a cookie by its whole name", () => {
    const request = new Request("https://bugs.example/", { headers: { cookie: "xdbs_at=no; dbs_at=yes%20it; other=1" } });
    expect(cookie(request, "dbs_at")).toBe("yes it");
    expect(cookie(request, "dbs_rt")).toBeNull();
  });
});
