import type { Finding } from "@/src/review/findings";

import { Diff, Proof, Source } from "./code";

/**
 * What every finding looks like, drawn by the same parts a review's page uses. The finding is
 * made up for this page (it is the example a review's goal shows its swarm), not taken from
 * anyone's repository.
 */
const EXAMPLE: Finding = {
  id: "F-01",
  severity: "high",
  category: "concurrency",
  title: "Two concurrent withdrawals both pass the balance check",
  file: "src/services/wallet.ts",
  line: 112,
  summary: "The balance is read, checked, then written back as a new total. Requests that arrive together all read the same balance and all pass.",
  impact: {
    usually: "When two requests can both pass the same check before either writes, a limit that looks enforced is not, and the damage grows with traffic.",
    here: "A customer who sends several withdrawals at once can take out more money than the wallet holds, and the ledger then shows a negative balance nobody approved.",
  },
  excerpt: {
    start: 108,
    lines: [
      "export async function withdraw(walletId: string, amount: Money) {",
      "  return db.transaction(async () => {",
      "    const wallet = await db.wallets.findById(walletId);",
      "    if (wallet.balance.lt(amount)) throw new InsufficientFunds();",
      "    await db.wallets.update(walletId, { balance: wallet.balance.minus(amount) });",
      "    await db.ledger.insert({ walletId, amount: amount.neg() });",
      "  });",
      "}",
    ],
  },
  proof: {
    command: "pnpm vitest run test/wallet.race.test.ts",
    output: "FAIL  test/wallet.race.test.ts > 50 parallel withdrawals of 10.00 from a wallet holding 50.00\nAssertionError: expected 50 to be 5\n  - Expected  5\n  + Received  50\n balance after: -450.00",
    patch: "diff --git a/test/wallet.race.test.ts b/test/wallet.race.test.ts\nnew file mode 100644\n--- /dev/null\n+++ b/test/wallet.race.test.ts\n@@ -0,0 +1,12 @@\n+import { expect, it } from \"vitest\";\n+import { withdraw } from \"../src/services/wallet\";\n+import { walletWith } from \"./fixtures\";\n+\n+it(\"50 parallel withdrawals of 10.00 from a wallet holding 50.00\", async () => {\n+  const wallet = await walletWith(\"50.00\");\n+  const tries = Array.from({ length: 50 }, () => withdraw(wallet.id, money(\"10.00\")));\n+  const done = await Promise.allSettled(tries);\n+  const passed = done.filter((result) => result.status === \"fulfilled\").length;\n+  expect(passed).toBe(5);\n+});",
  },
  foundBy: "codex-3",
  provedBy: "codex-14",
};

const OTHERS = [
  { id: "F-02", severity: "high", category: "security", title: "Export endpoint returns other tenants' invoices", loc: "src/api/export.ts:41" },
  { id: "F-03", severity: "medium", category: "data-loss", title: "Retry after a timeout writes the import twice", loc: "src/jobs/import.ts:207" },
  { id: "F-04", severity: "low", category: "correctness", title: "Monthly total drops the last day for users west of UTC", loc: "src/reports/month.ts:58" },
] as const;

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
          <div className="rv-item" role="listitem" aria-current="true">
            <i className={`sev-${finding.severity}`} />
            <span>
              <span className="top"><span>{finding.id} · {finding.category}</span><span className="st ready">Fix ready</span></span>
              <b>{finding.title}</b>
              <span className="loc">{finding.file}:{finding.line}</span>
            </span>
          </div>
          {OTHERS.map((other) => (
            <div key={other.id} className="rv-item" role="listitem">
              <i className={`sev-${other.severity}`} />
              <span>
                <span className="top"><span>{other.id} · {other.category}</span><span className="st open">Open</span></span>
                <b>{other.title}</b>
                <span className="loc">{other.loc}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="rv-detail">
          <div className="meta">
            <span className="sevtag"><i className={`sev-${finding.severity}`} />High</span>
            <span>{finding.category}</span>
            <span className="mono">{finding.id}</span>
            <span className="pill">Proved by a failing test</span>
            <span className="mono">found by {finding.foundBy}, proved by {finding.provedBy}</span>
          </div>
          <h2>{finding.title}</h2>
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
        </div>
      </div>
    </div>
  );
}
