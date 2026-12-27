/**
 * What a Review's swarm hands in: `findings.json`. Agents wrote it, about a repository neither
 * we nor the person control, so nothing in it is trusted: every field is checked for its type,
 * cut to a length, and stripped of control characters before a page shows it or a fix goal
 * quotes it. A file that is not this shape is refused whole, and the page then offers the
 * delivered files as they are.
 */
export const FINDINGS_FILE = "findings.json";
export const REPORT_FILE = "report.md";
export const SEVERITIES = ["critical", "high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];
/** `efficiency` is quiet waste: nothing fails, and something is spent that need not be. A category this list does not have is read as `other`. */
export const CATEGORIES = ["security", "correctness", "concurrency", "data-loss", "efficiency", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const FINDING_LIMITS = { findings: 200, title: 160, summary: 1200, impact: 400, cost: 200, basis: 300, reach: 600, who: 200, gains: 300, known: 10, path: 300, excerptLines: 30, line: 400, command: 400, output: 6000, patch: 60_000, seat: 40 } as const;
/** An issue or a pull request on GitHub, as `known` lists them. Anything else an agent wrote there is not a link the page shows. */
const KNOWN = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/(?:issues|pull)\/[1-9]\d{0,8}$/;

export const COST_KINDS = ["money", "users", "time", "exposure", "data"] as const;
export type CostKind = (typeof COST_KINDS)[number];

export type Finding = {
  id: string;
  severity: Severity;
  category: Category;
  title: string;
  file: string;
  line: number;
  summary: string;
  /**
   * Why the bug matters, for a reader who has not read the code: what a bug of this kind usually
   * leads to, and what it means in this project. Null in a review made before the swarm was asked for it.
   */
  impact: { usually: string; here: string } | null;
  /**
   * What leaving the bug unfixed costs, in one sentence with a number in it: money, the share of
   * users who hit it, time or work wasted, records exposed, data lost. `basis` says where the number
   * comes from. An estimate, and shown as one. Null in a review whose swarm was not asked for it.
   */
  cost: { kind: CostKind; line: string; basis: string | null } | null;
  /**
   * Who meets the bug: the path from something the project ships (a command, a route, an exported
   * function, a configuration key) to the defect, who sends the input, and, for a security finding,
   * what they can then do that they could not before. A failing test does not show any of it, and
   * a maintainer asks it first. Null in a review made before the swarm was asked for it.
   */
  reach: { path: string; who: string; gains: string | null } | null;
  /** Issues and pull requests on GitHub that already report this defect: it is still a bug, and already known. */
  known: string[];
  excerpt: { start: number; lines: string[] };
  proof: { command: string; output: string; patch: string };
  foundBy: string | null;
  provedBy: string | null;
};
export type ReviewFindings = {
  repository: string;
  commit: string;
  suspected: number | null;
  dismissed: number | null;
  /**
   * Suspects neither proved nor dismissed. A count and no more: which they are, and what is missing to
   * settle each, is in `report.md`, so nothing that reads this file can take one for a finding. Null in
   * a review made before the swarm was asked for it.
   */
  open: number | null;
  findings: Finding[];
};
export type ParsedFindings = { ok: true; review: ReviewFindings } | { ok: false; error: string };

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
/** Text as a page may show it: no control characters but newline and tab, and no longer than its limit. */
const clean = (value: unknown, limit: number, oneLine = false): string | null => {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/g, "\n").replace(oneLine ? /[\p{Cc}\u2028\u2029]/gu : /[^\P{Cc}\n\t]|[\u2028\u2029]/gu, oneLine ? " " : "");
  return [...text].slice(0, limit).join("");
};
const count = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000 ? value : null);
const ID = /^F-\d{2,3}$/;
const SHA = /^[0-9a-f]{40}$/;
/** A path inside the repository: relative, no `..` step, no backslash. */
const repoPath = (value: unknown): string | null => {
  const path = clean(value, FINDING_LIMITS.path, true)?.trim() ?? null;
  if (!path || path.startsWith("/") || path.includes("\\") || path.split("/").some((part) => part === ".." || part === "")) return null;
  return path;
};

function finding(value: unknown, index: number): Finding | string {
  const at = `findings[${index}]`;
  if (!record(value)) return `${at} is not an object`;
  const id = typeof value.id === "string" && ID.test(value.id) ? value.id : null;
  if (!id) return `${at}.id must read F-01, F-02, …`;
  const severity = SEVERITIES.find((item) => item === value.severity);
  if (!severity) return `${id}: severity must be one of ${SEVERITIES.join(", ")}`;
  const category = CATEGORIES.find((item) => item === value.category) ?? "other";
  const title = clean(value.title, FINDING_LIMITS.title, true)?.trim();
  if (!title) return `${id}: title is missing`;
  const file = repoPath(value.file);
  if (!file) return `${id}: file must be a path inside the repository`;
  const line = count(value.line);
  if (!line) return `${id}: line must be a line number`;
  const summary = clean(value.summary, FINDING_LIMITS.summary)?.trim();
  if (!summary) return `${id}: summary is missing`;
  // Asked for since 2026-12-04; a review without it, or with half of it, is still a review.
  const usually = record(value.impact) ? clean(value.impact.usually, FINDING_LIMITS.impact, true)?.replace(/\s+/g, " ").trim() : null;
  const here = record(value.impact) ? clean(value.impact.here, FINDING_LIMITS.impact, true)?.replace(/\s+/g, " ").trim() : null;
  const impact = usually && here ? { usually, here } : null;
  // Asked for since 2026-12-06; a review from before has none and is still a review.
  const costLine = record(value.cost) ? clean(value.cost.line, FINDING_LIMITS.cost, true)?.replace(/\s+/g, " ").trim() : null;
  const basis = record(value.cost) ? clean(value.cost.basis, FINDING_LIMITS.basis, true)?.replace(/\s+/g, " ").trim() || null : null;
  const cost = record(value.cost) && costLine ? { kind: COST_KINDS.find((item) => item === (value.cost as Record<string, unknown>).kind) ?? "users", line: costLine, basis } : null;
  if (!record(value.excerpt) || !Array.isArray(value.excerpt.lines) || !value.excerpt.lines.length) return `${id}: excerpt must quote the code`;
  const start = count(value.excerpt.start);
  if (!start) return `${id}: excerpt.start must be a line number`;
  const lines = value.excerpt.lines.slice(0, FINDING_LIMITS.excerptLines).map((item) => clean(item, FINDING_LIMITS.line, true)?.replace(/\s+$/, "") ?? null);
  if (lines.some((item) => item === null)) return `${id}: excerpt.lines must be text`;
  if (!record(value.proof)) return `${id}: proof is missing`;
  const command = clean(value.proof.command, FINDING_LIMITS.command, true)?.trim();
  const output = clean(value.proof.output, FINDING_LIMITS.output)?.trimEnd();
  const patch = clean(value.proof.patch, FINDING_LIMITS.patch)?.trimEnd();
  if (!command || !output || !patch) return `${id}: proof needs a command, its failing output and the patch that adds the test`;
  const seat = (name: unknown) => clean(name, FINDING_LIMITS.seat, true)?.trim() || null;
  // Asked for since 2026-12-11; a review from before has neither and is still a review.
  const line1 = (from: unknown, limit: number) => clean(from, limit, true)?.replace(/\s+/g, " ").trim() || null;
  const path = record(value.reach) ? line1(value.reach.path, FINDING_LIMITS.reach) : null;
  const who = record(value.reach) ? line1(value.reach.who, FINDING_LIMITS.who) : null;
  const reach = path && who ? { path, who, gains: line1((value.reach as Record<string, unknown>).gains, FINDING_LIMITS.gains) } : null;
  const known = Array.isArray(value.known) ? [...new Set(value.known.filter((item): item is string => typeof item === "string" && KNOWN.test(item.trim())).map((item) => item.trim()))].slice(0, FINDING_LIMITS.known) : [];
  return { id, severity, category, title, file, line, summary, impact, cost, reach, known, excerpt: { start, lines: lines as string[] }, proof: { command, output, patch }, foundBy: seat(value.found_by), provedBy: seat(value.proved_by) };
}

const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export function parseFindings(text: string): ParsedFindings {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: "findings.json is not valid JSON" };
  }
  if (!record(value)) return { ok: false, error: "findings.json is not an object" };
  if (value.version !== 1) return { ok: false, error: "findings.json is not version 1" };
  const commit = typeof value.commit === "string" && SHA.test(value.commit.toLowerCase()) ? value.commit.toLowerCase() : null;
  if (!commit) return { ok: false, error: "commit must be the full 40-character SHA that was reviewed" };
  const repository = clean(value.repository, 200, true)?.trim() ?? "";
  if (!Array.isArray(value.findings)) return { ok: false, error: "findings must be a list" };
  if (value.findings.length > FINDING_LIMITS.findings) return { ok: false, error: `more than ${FINDING_LIMITS.findings} findings` };
  const findings: Finding[] = [];
  const seen = new Set<string>();
  for (const [index, item] of value.findings.entries()) {
    const parsed = finding(item, index);
    if (typeof parsed === "string") return { ok: false, error: parsed };
    if (seen.has(parsed.id)) return { ok: false, error: `${parsed.id} appears twice` };
    seen.add(parsed.id);
    findings.push(parsed);
  }
  // Worst first, and within a severity in the order the swarm gave them.
  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
  return { ok: true, review: { repository, commit, suspected: count(value.suspected), dismissed: count(value.dismissed), open: count(value.open), findings } };
}

/**
 * What a review run on the person's own machine is checked against (`src/review/local.ts`), where
 * SharedNet's judge is not: the lines of the review's goal that a program can check. Every finding
 * must carry the impact and the cost the goal asks for, which `parseFindings` lets an older review
 * go without, and the report must be there. Null when the delivery holds; otherwise what is missing.
 */
export function deliveryProblem(findingsText: string | null, reportText: string | null): string | null {
  if (findingsText === null) return `deliverables/${FINDINGS_FILE} is not there`;
  const parsed = parseFindings(findingsText);
  if (!parsed.ok) return parsed.error;
  for (const item of parsed.review.findings) {
    if (!item.impact) return `${item.id}: impact needs both sentences, usually and here`;
    if (!item.cost?.basis) return `${item.id}: cost needs its line, with one figure, and the basis of that figure`;
    if (!item.reach) return `${item.id}: reach needs its path from something the project ships, and who sends the input`;
  }
  if (!reportText?.trim()) return `deliverables/${REPORT_FILE} is not there`;
  return null;
}

/**
 * The issues and pull requests a finding's `known` names on the reviewed repository itself, as the
 * page links them (`#12`). An address on another repository is left out: the swarm searched this one.
 */
export function knownIn(known: readonly string[], slug: string): Array<{ href: string; number: number }> {
  const prefix = `https://github.com/${slug.toLowerCase()}/`;
  return known.flatMap((href) => {
    const at = /\/(?:issues|pull)\/(\d+)$/.exec(href);
    return at && href.toLowerCase().startsWith(prefix) ? [{ href, number: Number(at[1]) }] : [];
  });
}
