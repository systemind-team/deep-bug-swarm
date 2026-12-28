/**
 * Draws the README's two flowcharts, each in a light and a dark SVG (the README shows one or the
 * other with <picture>): how a review works (review-*.svg) and the ways to run one (ways-*.svg).
 * Node and nothing else:
 *
 *   node docs/diagrams/diagrams.mjs
 */
import { writeFileSync } from "node:fs";

const THEMES = {
  light: { text: "#1f2328", soft: "#59636e", faint: "#818b98", frame: "#e1e4e8", box: "#aab2bb", line: "#8c959f", accent: "#2a78d6" },
  dark: { text: "#f0f6fc", soft: "#9198a1", faint: "#768390", frame: "#262c36", box: "#4d5561", line: "#6e7681", accent: "#4493f0" },
};
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A box: a title (in code type where `mono`) and up to two lines under it. `kind` is step, result (the delivery) or aside (a run that ends early). */
function box(c, { x, y, w, h, title, mono, lines = [], kind = "step" }) {
  const stroke = kind === "result" ? c.accent : c.box;
  const dash = kind === "aside" ? ` stroke-dasharray="4 3"` : "";
  const out = [`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${stroke}" stroke-width="${kind === "result" ? 1.5 : 1}"${dash}/>`];
  const block = lines.length ? 33 + 17 * (lines.length - 1) : 13;
  const first = y + (h - block) / 2 + 10;
  out.push(`<text x="${x + 14}" y="${first}" class="${kind === "aside" ? "t a" : mono ? "t m" : "t"}">${escape(title)}</text>`);
  lines.forEach((line, index) => out.push(`<text x="${x + 14}" y="${first + 20 + index * 17}" class="${line.mono ? "d m" : "d"}">${escape(line.text ?? line)}</text>`));
  return out.join("\n");
}

/** A line through `points`, with an arrowhead at its end. */
function arrow(c, points, { dashed = false, label, at } = {}) {
  const out = [`<polyline points="${points.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${c.line}" stroke-width="1"${dashed ? ` stroke-dasharray="4 3"` : ""}/>`];
  const [x1, y1] = points[points.length - 2];
  const [x2, y2] = points[points.length - 1];
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = (spread) => [x2 - 7 * Math.cos(angle + spread), y2 - 7 * Math.sin(angle + spread)].map((n) => n.toFixed(1)).join(",");
  out.push(`<polygon points="${x2},${y2} ${head(0.45)} ${head(-0.45)}" fill="${c.line}"/>`);
  if (label) out.push(`<text x="${at[0]}" y="${at[1]}" class="l"${at[2] ? ` text-anchor="${at[2]}"` : ""}>${escape(label)}</text>`);
  return out.join("\n");
}

function frame(c, { y, h, title }) {
  return `<rect x="0.5" y="${y + 0.5}" width="899" height="${h}" fill="none" stroke="${c.frame}" stroke-width="1"/>\n<text x="16" y="${y + 24}" class="f">${escape(title)}</text>`;
}

function page(c, width, height, title, description, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">${escape(title)}</title>
<desc id="desc">${escape(description)}</desc>
<style>
text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
.m { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
.t { font-size: 14px; font-weight: 600; fill: ${c.text}; }
.t.m { font-size: 13px; }
.t.a { font-weight: 500; fill: ${c.soft}; }
.d { font-size: 12.5px; fill: ${c.soft}; }
.d.m { font-size: 12px; }
.f { font-size: 13px; font-weight: 600; fill: ${c.soft}; }
.l { font-size: 12px; fill: ${c.faint}; }
</style>
${body}
</svg>
`;
}

// How a review works: three frames, four steps each, and the two places a run ends early.
const W = 190;
const GAP = 36;
const H = 80;
const col = (index) => 16 + index * (W + GAP);
function review(c) {
  const out = [];
  const row = (y, steps) => {
    steps.forEach((step, index) => {
      out.push(box(c, { x: col(index), y, w: W, h: H, ...step }));
      if (index < steps.length - 1) out.push(arrow(c, [[col(index) + W, y + H / 2], [col(index + 1), y + H / 2]], step.next ? { label: step.next, at: [col(index) + W + GAP / 2, y + H / 2 - 7, "middle"] } : {}));
    });
  };
  const aside = (y, label, step) => {
    const x = col(0) + W / 2;
    out.push(arrow(c, [[x, y + H], [x, y + H + 34]], { dashed: true, label, at: [x + 10, y + H + 21] }));
    out.push(box(c, { x: col(0), y: y + H + 34, w: W, h: 50, kind: "aside", ...step }));
  };

  out.push(frame(c, { y: 0, h: 134, title: "1 · Read all of it" }));
  row(38, [
    { title: "Clone", lines: ["the repository at one", "commit, in one place"] },
    { title: "areas.md", mono: true, lines: ["the source cut into", "areas of ~3,000 lines"] },
    { title: "Builders read", lines: ["claim an area, read it,", "mark it read, take another"] },
    { title: "Suspects", lines: ["file, line, and the", "input that breaks it"] },
  ]);
  out.push(arrow(c, [[450, 135], [450, 172]]));

  out.push(frame(c, { y: 172, h: 216, title: "2 · Prove each suspect" }));
  row(210, [
    { title: "Red team", lines: ["a test where and as the", "repository's tests are"], next: "fails" },
    { title: "Reach and known", lines: ["who gets there from what", "ships; reported before?"] },
    { title: "Judge", lines: ["every checkbox line", "of the goal"] },
    { title: "findings.json", mono: true, kind: "result", lines: [{ text: "report.md", mono: true }, "written after each proof"] },
  ]);
  aside(210, "does not fail", { title: "Dismissed or still open", lines: ["each with the reason"] });
  out.push(arrow(c, [[450, 389], [450, 428]], { label: "you press Fix on a finding", at: [460, 413] }));

  out.push(frame(c, { y: 428, h: 216, title: "3 · Fix, one finding at a time" }));
  row(466, [
    { title: "Proof run again", lines: ["on the latest", "default branch"], next: "fails" },
    { title: "Smallest patch", lines: ["the failing test stays", "as the regression test"] },
    { title: "Suite", lines: ["the repository's own", "tests, before and after"] },
    { title: "Pull request text", kind: "result", lines: ["in the repository's style;", "you decide if it is sent"] },
  ]);
  aside(466, "passes", { title: "Fixed upstream: a note" });
  return page(c, 900, 646, "How a review works",
    "Read all of it: clone the repository at one commit; areas.md cuts the source into areas of about 3,000 lines; builders claim an area, read it, mark it read and take another; they raise suspects with file, line and the input that breaks it. Prove each suspect: the red team writes a test where and as the repository's tests are; a suspect whose test fails gets its reach and known reports checked, a suspect is dismissed for what makes the code safe, and one neither proved nor dismissed is reported as still open; a judge checks every checkbox line of the goal; findings.json and report.md are written after each proof. Fix, one finding at a time, when you press Fix: the proof runs again on the latest default branch, and if it passes the bug was fixed upstream and the run ends with a note; otherwise the smallest patch, the failing test kept as the regression test, the repository's suite before and after, and pull request text in the repository's style, which you decide whether to send.",
    out.join("\n"));
}

// The ways to run a review: five ways in, two places the agents run, one delivery.
function ways(c) {
  const out = [];
  const entries = [
    { title: "The website", lines: ["deep-bug-swarm.vercel.app"] },
    { title: "Your copy of the site", lines: ["pnpm dev, with an API key"] },
    { title: "The swarm API", lines: [{ text: "POST …/goal-mode/runs", mono: true }] },
    { title: "Your coding agent", lines: ["MCP, or sharednet.ai/swarm.md"] },
    { title: "Your machine", lines: [{ text: "scripts/local-review.ts", mono: true }] },
  ];
  const middle = (index) => index * 70 + 29;
  entries.forEach((entry, index) => out.push(box(c, { x: 0.5, y: index * 70 + 0.5, w: 260, h: 58, ...entry })));
  const hosted = { x: 330.5, y: 94.5, w: 260, h: 80 };
  const mine = { x: 330.5, y: 269.5, w: 260, h: 80 };
  const result = { x: 660.5, y: 182.5, w: 239, h: 80 };
  out.push(box(c, { ...hosted, title: "SharedNet's machines", lines: ["16 agents or more in one Room:", "SharedNet's agents, or your own"] }));
  out.push(box(c, { ...mine, title: "Docker on your machine", lines: ["your own Codex or Claude Code;", "the Room on SharedNet or local"] }));
  out.push(box(c, { ...result, title: "findings.json", mono: true, kind: "result", lines: [{ text: "report.md", mono: true }, "every bug with a failing test"] }));
  for (let index = 0; index < 4; index++) out.push(`<line x1="261" y1="${middle(index) + 0.5}" x2="296" y2="${middle(index) + 0.5}" stroke="${c.line}" stroke-width="1"/>`);
  out.push(`<line x1="296" y1="${middle(0) + 0.5}" x2="296" y2="${middle(3) + 0.5}" stroke="${c.line}" stroke-width="1"/>`);
  out.push(arrow(c, [[296, 134.5], [330, 134.5]]));
  out.push(arrow(c, [[261, middle(4) + 0.5], [330, middle(4) + 0.5]]));
  out.push(`<line x1="591" y1="134.5" x2="625" y2="134.5" stroke="${c.line}" stroke-width="1"/>`, `<line x1="591" y1="309.5" x2="625" y2="309.5" stroke="${c.line}" stroke-width="1"/>`, `<line x1="625" y1="134.5" x2="625" y2="309.5" stroke="${c.line}" stroke-width="1"/>`);
  out.push(arrow(c, [[625, 222.5], [660, 222.5]]));
  return page(c, 900, 351, "Ways to run a review",
    "The website, your own copy of the site, the swarm API and your coding agent all run the review on SharedNet's machines, with 16 agents or more in one Room, SharedNet's or your own. scripts/local-review.ts runs it in Docker on your machine, with your own Codex or Claude Code, and the Room on SharedNet or local. Both deliver findings.json and report.md: every bug with a failing test.",
    out.join("\n"));
}

for (const [theme, c] of Object.entries(THEMES)) {
  writeFileSync(new URL(`review-${theme}.svg`, import.meta.url), review(c));
  writeFileSync(new URL(`ways-${theme}.svg`, import.meta.url), ways(c));
}
console.log("Wrote review-light.svg, review-dark.svg, ways-light.svg and ways-dark.svg.");
