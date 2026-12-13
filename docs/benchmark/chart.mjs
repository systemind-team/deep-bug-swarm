/**
 * Draws the benchmark's results from results.json: results-light.svg and results-dark.svg (the
 * README shows one or the other with <picture>), and the result tables in README.md, between the
 * `<!-- table:<set id> -->` marks. Node and nothing else:
 *
 *   node docs/benchmark/chart.mjs
 *
 * A new tool is a new row in results.json, then this command.
 */
import { readFileSync, writeFileSync } from "node:fs";

const here = (name) => new URL(name, import.meta.url);
const data = JSON.parse(readFileSync(here("results.json"), "utf8"));

const THEMES = {
  light: { page: "#ffffff", text: "#1f2328", soft: "#59636e", faint: "#818b98", grid: "#e8eaed", axis: "#c3c8ce", this: "#2a78d6", ours: "#86b6ef", other: "#7d838a" },
  dark: { page: "#0d1117", text: "#f0f6fc", soft: "#9198a1", faint: "#768390", grid: "#21262d", axis: "#3d444d", this: "#4493f0", ours: "#24578f", other: "#7d848c" },
};
const LEGEND = [
  ["this", "This version"],
  ["ours", "Earlier versions of this swarm"],
  ["other", "Other tools"],
];

const WIDTH = 900;
const BAR = 12;
const ROW = 46;
const ratio = (pair) => (pair && pair[1] > 0 ? pair[0] / pair[1] : null);
const percent = (value) => `${Math.round(value * 100)}%`;
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Recall shares one scale across the sets, with room above the best row; precision runs to 100%.
const best = Math.max(...data.sets.flatMap((set) => set.rows.map((row) => ratio(row.found) ?? 0)));
const recallMost = Math.max(0.1, Math.ceil(best * 10 + 1e-9) / 10);
const COLUMNS = [
  { key: "found", x: 300, width: 190, most: recallMost, step: recallMost <= 0.5 ? 0.1 : 0.2, title: "Known bugs found", sub: "recall · higher is better" },
  { key: "real", x: 610, width: 190, most: 1, step: 0.25, title: "Findings judged real", sub: "precision · higher is better" },
];

function svg(theme) {
  const c = THEMES[theme];
  const out = [];
  let y = 0;

  let x = 0;
  for (const [group, label] of LEGEND) {
    out.push(`<rect x="${x}" y="${y + 4}" width="10" height="10" fill="${c[group]}"/>`, `<text x="${x + 16}" y="${y + 13}" class="s">${escape(label)}</text>`);
    x += 16 + label.length * 6.4 + 28;
  }
  y += 44;

  for (const set of data.sets) {
    out.push(`<text x="0" y="${y + 16}" class="h">${escape(set.title)}</text>`, `<text x="0" y="${y + 38}" class="s">${escape(set.note)}</text>`);
    y += 72;
    for (const column of COLUMNS) {
      out.push(`<text x="${column.x}" y="${y}" class="c">${escape(column.title)}</text>`, `<text x="${column.x}" y="${y + 17}" class="f">${escape(column.sub)}</text>`);
    }
    y += 40;
    const top = y + 6;
    const bottom = top + set.rows.length * ROW;
    for (const column of COLUMNS) {
      for (let tick = 0; tick <= column.most + 1e-9; tick += column.step) {
        const tx = column.x + (tick / column.most) * column.width;
        out.push(`<line x1="${tx}" y1="${top}" x2="${tx}" y2="${bottom}" stroke="${tick === 0 ? c.axis : c.grid}" stroke-width="1"/>`);
        out.push(`<text x="${tx}" y="${y}" class="f" text-anchor="${tick === 0 ? "start" : "middle"}">${percent(tick)}</text>`);
      }
    }
    set.rows.forEach((row, index) => {
      const rowTop = top + index * ROW;
      const middle = rowTop + 17;
      if (index > 0 && row.group !== set.rows[index - 1].group) out.push(`<line x1="0" y1="${rowTop}" x2="${WIDTH}" y2="${rowTop}" stroke="${c.grid}" stroke-width="1"/>`);
      out.push(`<text x="0" y="${middle + 4.5}" class="${row.group === "this" ? "n b" : "n"}">${escape(row.name)}<tspan class="d" dx="6">${escape(row.detail ?? "")}</tspan></text>`);
      if (row.scope) out.push(`<text x="0" y="${middle + 21}" class="f">${escape(row.scope)}</text>`);
      for (const column of COLUMNS) {
        const value = ratio(row[column.key]);
        if (value === null) {
          out.push(`<text x="${column.x + 6}" y="${middle + 4}" class="f">not measured</text>`);
          continue;
        }
        const length = Math.max(value > 0 ? 2 : 0, (value / column.most) * column.width);
        if (length > 0) out.push(`<rect x="${column.x}" y="${middle - BAR / 2}" width="${length.toFixed(1)}" height="${BAR}" fill="${c[row.group]}"/>`);
        const [count, of] = row[column.key];
        out.push(`<text x="${(column.x + length + 6).toFixed(1)}" y="${middle + 4.5}" class="v">${percent(value)}<tspan class="f" dx="6">${count}/${of}</tspan></text>`);
      }
    });
    y = bottom + 40;
  }
  out.push(`<text x="0" y="${y - 6}" class="f">${escape(data.footnote)}</text>`);
  const height = y + 4;

  const said = data.sets.map((set) => `${set.title}: ${set.rows.map((row) => `${row.name} (${[row.detail, row.scope].filter(Boolean).join(", ")}) found ${row.found ? `${row.found[0]} of ${row.found[1]}` : "not measured"}, ${row.real ? `${row.real[0]} of ${row.real[1]}` : "not measured"} judged real`).join("; ")}.`).join(" ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">Known bugs found and findings judged real, by tool</title>
<desc id="desc">${escape(said)}</desc>
<style>
text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; font-variant-numeric: tabular-nums; }
.h { font-size: 17px; font-weight: 600; fill: ${c.text}; }
.c { font-size: 14px; font-weight: 600; fill: ${c.text}; }
.n { font-size: 14.5px; font-weight: 500; fill: ${c.text}; }
.b { font-weight: 700; }
.d { font-size: 13px; font-weight: 400; fill: ${c.soft}; }
.v { font-size: 13.5px; font-weight: 600; fill: ${c.text}; paint-order: stroke; stroke: ${c.page}; stroke-width: 4px; stroke-linejoin: round; }
.s { font-size: 13px; fill: ${c.soft}; }
.f { font-size: 12px; font-weight: 400; fill: ${c.faint}; }
</style>
${out.join("\n")}
</svg>
`;
}

function table(set) {
  const fraction = (pair) => (pair ? `${pair[0]}/${pair[1]}` : "not measured");
  // A figure stays on one line in a narrow column: the spaces in it do not break.
  const share = (pair) => (pair && pair[1] > 0 ? `${percent(pair[0] / pair[1])}&nbsp;(${fraction(pair)})` : fraction(pair));
  const lines = [
    "| | Ran on | Known bugs found | Findings | Judged real | \"High\" security judged wrong | Time | Tokens | Cost |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...set.rows.map((row) => `| ${row.group === "this" ? `**${row.name}, ${row.detail}**` : `${row.name}, ${row.detail}`} | ${row.scope ?? "all"} | ${share(row.found)} | ${row.findings ?? ""} | ${share(row.real)} | ${fraction(row.highSecurityWrong)} | ${row.minutes ? `${row.minutes}&nbsp;min` : ""} | ${row.tokens ?? ""} | ${typeof row.usd === "number" ? `$${row.usd.toFixed(2)}` : ""} |`),
  ];
  return lines.join("\n");
}

for (const theme of Object.keys(THEMES)) writeFileSync(here(`results-${theme}.svg`), svg(theme));
const readme = here("README.md");
let text = readFileSync(readme, "utf8");
for (const set of data.sets) {
  const open = `<!-- table:${set.id} -->`;
  const close = `<!-- /table:${set.id} -->`;
  const start = text.indexOf(open);
  const end = text.indexOf(close);
  if (start === -1 || end < start) throw new Error(`README.md has no ${open} … ${close}`);
  text = `${text.slice(0, start + open.length)}\n${table(set)}\n${text.slice(end)}`;
}
writeFileSync(readme, text);
console.log(`Wrote results-light.svg, results-dark.svg and ${data.sets.length} tables in README.md.`);
