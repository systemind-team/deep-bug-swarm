/**
 * Draws the leaderboard from results.json: results-light.svg and results-dark.svg (the README shows
 * one or the other with <picture>), and the table in README.md between `<!-- table -->` and
 * `<!-- /table -->`. Node and nothing else:
 *
 *   node docs/benchmark/chart.mjs
 *
 * A new tool is a new row in results.json, then this command. Every row is measured on the same
 * repositories, so a row without one count per repository is refused.
 */
import { readFileSync, writeFileSync } from "node:fs";

const here = (name) => new URL(name, import.meta.url);
const data = JSON.parse(readFileSync(here("results.json"), "utf8"));
const repos = data.repositories;
const total = repos.reduce((sum, repo) => sum + repo.bugs, 0);
for (const row of data.rows) {
  if (!Array.isArray(row.fixed) || row.fixed.length !== repos.length) throw new Error(`${row.name}: give one count for each of ${repos.map((repo) => repo.name).join(", ")}`);
  row.fixed.forEach((count, index) => {
    if (!Number.isInteger(count) || count < 0 || count > repos[index].bugs) throw new Error(`${row.name}: ${count} is not a count of ${repos[index].name}'s ${repos[index].bugs} bugs`);
  });
}
const sum = (row) => row.fixed.reduce((a, b) => a + b, 0);
/** A row's bar: its runs' mean where it ran more than once. */
const score = (row) => (row.runs ? row.runs.reduce((a, b) => a + b, 0) / row.runs.length : sum(row));
const money = (usd) => `$${Math.round(usd).toLocaleString("en-US")}`;
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rows = [...data.rows].sort((a, b) => score(b) - score(a));

const THEMES = {
  light: { page: "#ffffff", text: "#1f2328", soft: "#59636e", faint: "#818b98", grid: "#e8eaed", axis: "#c3c8ce", this: "#2a78d6", other: "#7d838a" },
  dark: { page: "#0d1117", text: "#f0f6fc", soft: "#9198a1", faint: "#768390", grid: "#21262d", axis: "#3d444d", this: "#4493f0", other: "#7d848c" },
};
const WIDTH = 900;
const X = 330;
const SPAN = 470;
const ROW = 48;
const BAR = 14;

function svg(theme) {
  const c = THEMES[theme];
  const out = [];
  out.push(`<text x="0" y="18" class="h">Hidden bugs fixed, out of ${total}</text>`);
  out.push(`<text x="0" y="40" class="s">${escape(`${data.benchmark.name}: ${repos.map((repo) => `${repo.name} (${repo.bugs})`).join(", ")}`)}</text>`);
  const ticksY = 76;
  const top = ticksY + 10;
  const bottom = top + rows.length * ROW;
  for (let tick = 0; tick <= total; tick += 10) {
    const x = X + (tick / total) * SPAN;
    out.push(`<line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke="${tick === 0 ? c.axis : c.grid}" stroke-width="1"/>`, `<text x="${x}" y="${ticksY}" class="f" text-anchor="${tick === 0 ? "start" : "middle"}">${tick}</text>`);
  }
  out.push(`<line x1="${X + SPAN}" y1="${top}" x2="${X + SPAN}" y2="${bottom}" stroke="${c.grid}" stroke-width="1"/>`, `<text x="${X + SPAN}" y="${ticksY}" class="f" text-anchor="middle">${total}</text>`);
  rows.forEach((row, index) => {
    const rowTop = top + index * ROW;
    const middle = rowTop + 18;
    if (index > 0 && row.group !== rows[index - 1].group) out.push(`<line x1="0" y1="${rowTop}" x2="${WIDTH}" y2="${rowTop}" stroke="${c.grid}" stroke-width="1"/>`);
    out.push(`<text x="0" y="${middle + 5}" class="${row.group === "this" ? "n b" : "n"}">${escape(row.name)}<tspan class="d" dx="7">${escape(row.detail ?? "")}</tspan></text>`);
    out.push(`<text x="0" y="${middle + 22}" class="f">${escape(repos.map((repo, i) => `${repo.name} ${row.fixed[i]}`).join(" · "))}</text>`);
    const value = score(row);
    const length = Math.max(value > 0 ? 2 : 0, (value / total) * SPAN);
    if (length > 0) out.push(`<rect x="${X}" y="${middle - BAR / 2}" width="${length.toFixed(1)}" height="${BAR}" fill="${c[row.group]}"/>`);
    const shown = row.runs ? `${value % 1 ? value.toFixed(1) : value}` : `${value}`;
    const extra = [row.runs ? `runs ${row.runs.join(" and ")}` : null, money(row.usd)].filter(Boolean).join(" · ");
    out.push(`<text x="${(X + length + 8).toFixed(1)}" y="${middle + 5}" class="v">${shown}<tspan class="f" dx="7">${escape(extra)}</tspan></text>`);
  });
  out.push(`<text x="0" y="${bottom + 30}" class="f">${escape(data.footnote)}</text>`);
  const height = bottom + 40;
  const said = rows.map((row) => `${row.name} (${row.detail}): ${sum(row)} of ${total}${row.runs ? ` (runs: ${row.runs.join(" and ")})` : ""}, ${money(row.usd)}`).join("; ");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-labelledby="title desc">
<title id="title">Hidden bugs fixed on ${escape(data.benchmark.name)}, out of ${total}</title>
<desc id="desc">${escape(said)}.</desc>
<style>
text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; font-variant-numeric: tabular-nums; }
.h { font-size: 17px; font-weight: 600; fill: ${c.text}; }
.s { font-size: 13px; fill: ${c.soft}; }
.n { font-size: 14.5px; font-weight: 500; fill: ${c.text}; }
.b { font-weight: 700; }
.d { font-size: 13px; font-weight: 400; fill: ${c.soft}; }
.v { font-size: 14px; font-weight: 600; fill: ${c.text}; paint-order: stroke; stroke: ${c.page}; stroke-width: 4px; stroke-linejoin: round; }
.f { font-size: 12px; font-weight: 400; fill: ${c.faint}; }
</style>
${out.join("\n")}
</svg>
`;
}

function table() {
  const lines = [
    `| | ${repos.map((repo) => `[${repo.name}](https://github.com/${repo.repo}) /${repo.bugs}`).join(" | ")} | Total /${total} | Cost |`,
    `| --- | ${repos.map(() => "---:").join(" | ")} | ---: | ---: |`,
    ...rows.map((row) => {
      const name = `${row.name}, ${row.detail}`;
      const totalCell = row.runs ? `${sum(row)}, then ${row.runs.slice(1).join(", ")}` : `${sum(row)}`;
      return `| ${row.group === "this" ? `**${name}**` : name} | ${row.fixed.join(" | ")} | ${row.group === "this" ? `**${totalCell}**` : totalCell} | ${money(row.usd)} |`;
    }),
  ];
  return lines.join("\n");
}

for (const theme of Object.keys(THEMES)) writeFileSync(here(`results-${theme}.svg`), svg(theme));
const readme = here("README.md");
const text = readFileSync(readme, "utf8");
const open = "<!-- table -->";
const close = "<!-- /table -->";
const start = text.indexOf(open);
const end = text.indexOf(close);
if (start === -1 || end < start) throw new Error(`README.md has no ${open} … ${close}`);
writeFileSync(readme, `${text.slice(0, start + open.length)}\n${table()}\n${text.slice(end)}`);
console.log("Wrote results-light.svg, results-dark.svg and the table in README.md.");
