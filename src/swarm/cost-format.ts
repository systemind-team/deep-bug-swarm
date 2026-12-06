/** Dollars as a person reads them: cents below a hundred, whole dollars above, never "$0.00" for something that cost. */
export function dollars(usd: number): string {
  if (usd > 0 && usd < 0.01) return "<$0.01";
  return usd < 100 ? `$${usd.toFixed(2)}` : `$${Math.round(usd).toLocaleString("en-US")}`;
}

/** A count of tokens in three figures: 913K, 158M, 1.26B. */
export function tokenCount(count: number): string {
  for (const [size, unit] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) {
    if (count >= size) return `${Number((count / size).toPrecision(3))}${unit}`;
  }
  return String(Math.round(count));
}
