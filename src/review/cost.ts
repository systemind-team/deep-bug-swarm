/**
 * A finding's cost sentence, cut where its figures are, so a page can set them apart: "$1,300",
 * "5%", "1 in 20", "4 seconds", "10 times". The sentence is the swarm's; nothing is computed here.
 */
export type CostPart = { text: string; figure: boolean };

const FIGURE = /\b1 in \d[\d,]*|(?:[$€£¥]\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:%|×|ms\b|GB\b|MB\b|KB\b|[kKMB]\b)|\s(?:times|seconds?|minutes?|hours?|days?|million|billion|thousand)\b)?/g;

export function costParts(line: string): CostPart[] {
  const parts: CostPart[] = [];
  let at = 0;
  for (const match of line.matchAll(FIGURE)) {
    const start = match.index ?? 0;
    if (start > at) parts.push({ text: line.slice(at, start), figure: false });
    parts.push({ text: match[0], figure: true });
    at = start + match[0].length;
  }
  if (at < line.length) parts.push({ text: line.slice(at), figure: false });
  return parts;
}
