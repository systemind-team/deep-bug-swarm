import { describe, expect, it } from "vitest";

import type { Finding } from "./findings";
import { countVerdicts, isTestPath, OUTPUT_TAIL, patchFiles, patchText, reproduced, tail, verdictOf } from "./verify";

describe("isTestPath", () => {
  it("knows test files by their folder or their name, in the common ecosystems", () => {
    for (const path of [
      "tests/a.ts",
      "packages/x/test/a.js",
      "src/__tests__/a.tsx",
      "spec/models/user_spec.rb",
      "pkg/plumbing/format/idxfile/decoder_test.go",
      "src/a.test.ts",
      "src/a.spec.js",
      "lib/test_parser.py",
      "src/test/java/org/x/ParserTest.java",
      "Tests/ParserTests.cs",
      "internal/testdata/broken.pack",
      "e2e/login.ts",
    ])
      expect(isTestPath(path), path).toBe(true);
  });
  it("does not take code for a test because a word in it looks like one", () => {
    for (const path of ["src/attest.ts", "src/contest/entry.py", "lib/testify.go", "src/latest.rs", "src/Test.java", "README.md", "src/lib.rs"])
      expect(isTestPath(path), path).toBe(false);
  });
});

describe("verdictOf", () => {
  it("reads a failing command after an applied patch as a reproduced bug", () => {
    expect(verdictOf({ setupOk: true, applied: true, timedOut: false, exit: 1 })).toBe("reproduced");
    expect(verdictOf({ setupOk: true, applied: true, timedOut: false, exit: 2 })).toBe("reproduced");
  });
  it("never confirms a finding when the setup failed, whatever the command did", () => {
    expect(verdictOf({ setupOk: false, applied: true, timedOut: false, exit: 1 })).toBe("unverifiable");
    expect(verdictOf({ setupOk: false, applied: false, timedOut: false, exit: null })).toBe("unverifiable");
  });
  it("tells a passing test, a patch that did not apply, a hang and a missing tool apart", () => {
    expect(verdictOf({ setupOk: true, applied: true, timedOut: false, exit: 0 })).toBe("not_reproduced");
    expect(verdictOf({ setupOk: true, applied: false, timedOut: false, exit: null })).toBe("patch_failed");
    expect(verdictOf({ setupOk: true, applied: true, timedOut: true, exit: null })).toBe("timeout");
    expect(verdictOf({ setupOk: true, applied: true, timedOut: false, exit: 127 })).toBe("not_runnable");
    expect(verdictOf({ setupOk: true, applied: true, timedOut: false, exit: 126 })).toBe("not_runnable");
  });
});

describe("patchFiles", () => {
  it("lists what a diff adds, changes and deletes", () => {
    const patch = [
      "diff --git a/tests/new.test.ts b/tests/new.test.ts",
      "new file mode 100644",
      "--- /dev/null",
      "+++ b/tests/new.test.ts",
      "@@ -0,0 +1 @@",
      "+test",
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1 +1 @@",
      "-a",
      "+b",
      "diff --git a/tests/old.test.ts b/tests/old.test.ts",
      "deleted file mode 100644",
      "--- a/tests/old.test.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-old",
    ].join("\n");
    expect(patchFiles(patch)).toEqual(["tests/new.test.ts", "src/a.ts", "tests/old.test.ts"]);
  });
  it("gives nothing for text that is not a diff", () => expect(patchFiles("not a patch")).toEqual([]));
});

describe("patchText and tail", () => {
  it("ends a patch with the newline git apply needs, once", () => {
    expect(patchText("+a")).toBe("+a\n");
    expect(patchText("+a\n")).toBe("+a\n");
  });
  it("keeps the end of the output, without terminal colour codes", () => {
    expect(tail("\u001b[31mFAIL\u001b[39m tests/a.test.ts")).toBe("FAIL tests/a.test.ts");
    const long = `${"x".repeat(OUTPUT_TAIL)}END`;
    expect(tail(long)).toBe(`…${"x".repeat(OUTPUT_TAIL - 3)}END`);
  });
});

describe("countVerdicts and reproduced", () => {
  const run = (id: string, verdict: "reproduced" | "not_reproduced" | "unverifiable") => ({ id, verdict, exit: 1, secs: 1, changed: [], test_only: true, output: "" });
  it("counts every verdict, the ones that did not happen as 0", () => {
    expect(countVerdicts([run("F-01", "reproduced"), run("F-02", "reproduced"), run("F-03", "not_reproduced")])).toEqual({
      reproduced: 2,
      not_reproduced: 1,
      patch_failed: 0,
      timeout: 0,
      not_runnable: 0,
      unverifiable: 0,
    });
  });
  it("keeps only the findings whose proof reproduced, in the findings' order", () => {
    const findings = ["F-01", "F-02", "F-03"].map((id) => ({ id }) as Finding);
    const kept = reproduced(findings, { runs: [run("F-03", "reproduced"), run("F-02", "not_reproduced"), run("F-01", "reproduced")] });
    expect(kept.map(({ finding }) => finding.id)).toEqual(["F-01", "F-03"]);
  });
});
