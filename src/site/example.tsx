import type { Finding } from "@/src/review/findings";

import { Diff, Proof, Source } from "./code";
import { Cost, CostRow } from "./cost";

/**
 * What every finding looks like, drawn by the same parts a review's page uses. The finding is
 * made up for this page (it is the example a review's goal shows its swarm), not taken from
 * anyone's repository.
 */
const EXAMPLE: Finding = {
  id: "F-03",
  severity: "medium",
  category: "efficiency",
  title: "The dashboard loads each invoice's customer with a query of its own",
  file: "src/pages/dashboard.ts",
  line: 44,
  summary: "The page reads the account's invoices, then asks the database for the customer of each one inside the loop. Nothing fails: the page only takes one more query for every invoice the account has.",
  impact: {
    usually: "Work that grows with the data makes a page slower every month, and nothing reports it: it never fails, it only takes longer until people stop waiting.",
    here: "Accounts with a few hundred invoices already wait seconds for their dashboard, and the largest customers wait longest.",
  },
  cost: {
    kind: "time",
    line: "Every dashboard visit waits 4 seconds for queries it does not need.",
    basis: "Measured in the proof: an account with 200 invoices took 201 queries and 4.1 s; the page needs 2 queries.",
  },
  reach: {
    path: "GET /dashboard (src/routes.ts:18) calls dashboard (src/pages/dashboard.ts:41), which runs the query at line 44 once per invoice",
    who: "every signed-in user who opens their dashboard",
    gains: null,
  },
  known: [],
  excerpt: {
    start: 41,
    lines: [
      "export async function dashboard(accountId: string) {",
      "  const invoices = await db.invoices.where({ accountId });",
      "  for (const invoice of invoices) {",
      "    invoice.customer = await db.customers.findById(invoice.customerId);",
      "  }",
      "  return render(invoices);",
      "}",
    ],
  },
  proof: {
    command: "pnpm vitest run test/dashboard.queries.test.ts",
    output: "FAIL  test/dashboard.queries.test.ts > a dashboard of 200 invoices takes a constant number of queries\nAssertionError: expected 201 to be less than or equal to 2\n  queries: 201   time: 4.1 s",
    patch: "diff --git a/test/dashboard.queries.test.ts b/test/dashboard.queries.test.ts\nnew file mode 100644\n--- /dev/null\n+++ b/test/dashboard.queries.test.ts\n@@ -0,0 +1,11 @@\n+import { expect, it } from \"vitest\";\n+import { dashboard } from \"../src/pages/dashboard\";\n+import { accountWith, countQueries } from \"./fixtures\";\n+\n+it(\"a dashboard of 200 invoices takes a constant number of queries\", async () => {\n+  const account = await accountWith({ invoices: 200 });\n+  const queries = await countQueries(() => dashboard(account.id));\n+  expect(queries).toBeLessThanOrEqual(2);\n+});",
  },
  foundBy: "codex-41",
  provedBy: "codex-7",
};

/** The other rows of the example's list: each with the one sentence of what it costs. */
const BEFORE = [
  { id: "F-01", severity: "high", category: "security", title: "Export endpoint returns other tenants' invoices", cost: "Any signed-in customer can download all 12,400 invoices of every other company.", loc: "src/api/export.ts:41", status: "Open" },
  { id: "F-02", severity: "high", category: "concurrency", title: "Two concurrent withdrawals both pass the balance check", cost: "One burst of requests lets a customer withdraw 10 times what their wallet holds.", loc: "src/services/wallet.ts:112", status: "Fix ready" },
] as const;
const AFTER = [
  { id: "F-04", severity: "low", category: "data-loss", title: "A retry after a timeout writes the import twice", cost: "About 1 in 30 imports is stored twice, and nothing reports it.", loc: "src/jobs/import.ts:207", status: "Open" },
] as const;

function Row({ id, severity, category, title, cost, loc, status }: Readonly<{ id: string; severity: string; category: string; title: string; cost: string; loc: string; status: string }>) {
  return (
    <div className="rv-item" role="listitem">
      <i className={`sev-${severity}`} />
      <span>
        <span className="top"><span>{id} · {category}</span><span className={`st ${status === "Open" ? "open" : "ready"}`}>{status}</span></span>
        <b>{title}</b>
        <CostRow cost={{ kind: "users", line: cost, basis: null }} />
        <span className="loc">{loc}</span>
      </span>
    </div>
  );
}

export function ExampleFinding() {
  const finding = EXAMPLE;
  return (
    <div className="dbs-example" aria-label="An example finding">
      <div className="rv-bar">
        <div className="rv-repo"><h1>example/payments</h1><span className="mono">3f9c2e1</span><span className="pill sample">example, not a real repository</span></div>
        <div className="rv-actions"><span style={{ fontSize: 13.5, color: "var(--soft)" }}>31 suspected → 4 proved · 27 dismissed by the red team</span></div>
      </div>
      <div className="rv-main">
        <div className="rv-list" role="list">
          {BEFORE.map((row) => <Row key={row.id} {...row} />)}
          <div className="rv-item" role="listitem" aria-current="true">
            <i className={`sev-${finding.severity}`} />
            <span>
              <span className="top"><span>{finding.id} · {finding.category}</span><span className="st open">Open</span></span>
              <b>{finding.title}</b>
              <CostRow cost={finding.cost} />
              <span className="loc">{finding.file}:{finding.line}</span>
            </span>
          </div>
          {AFTER.map((row) => <Row key={row.id} {...row} />)}
        </div>
        <div className="rv-detail">
          <div className="meta">
            <span className="sevtag"><i className={`sev-${finding.severity}`} />Medium</span>
            <span>{finding.category}</span>
            <span className="mono">{finding.id}</span>
            <span className="pill">Proved by a failing test</span>
            <span className="mono">found by {finding.foundBy}, proved by {finding.provedBy}</span>
          </div>
          <h2>{finding.title}</h2>
          {finding.cost ? <Cost cost={finding.cost} /> : null}
          <p className="why">{finding.summary}</p>
          {finding.impact ? (
            <dl className="rv-impact" aria-label="Why it matters">
              <div><dt>Bugs like this</dt><dd>{finding.impact.usually}</dd></div>
              <div><dt>In this codebase</dt><dd>{finding.impact.here}</dd></div>
            </dl>
          ) : null}
          <div className="rv-sec">
            <h3>{finding.file}:{finding.line}</h3>
            <Source start={finding.excerpt.start} lines={finding.excerpt.lines} hit={finding.line} />
          </div>
          <div className="rv-sec">
            <h3>Proof</h3>
            <Proof command={finding.proof.command} output={finding.proof.output} />
            <details style={{ marginTop: 10 }}>
              <summary className="rv-note" style={{ cursor: "pointer" }}>The test that fails</summary>
              <div style={{ marginTop: 10 }}><Diff text={finding.proof.patch} /></div>
            </details>
          </div>
          {/* The buttons of a real review, drawn here and not wired: this finding is an example. */}
          <div className="fixbar" aria-hidden="true">
            <span className="btn primary">Fix this</span>
            <span className="btn ghost">Fix all 4</span>
            <span className="rv-note">Four agents write the patch and run the tests; one of them is there to break it.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
