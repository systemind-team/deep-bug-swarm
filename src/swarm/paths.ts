/**
 * Which calls the proxy (`app/api/swarm/[...path]/route.ts`) passes to SharedNet, and nothing else:
 * the swarm routes a review uses, by method. A run is named by a version 4 UUID and a file by a
 * plain name, so no path can climb out of `/api/prometheus/goal-mode`.
 */
export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
export const KEY = /^snk_[A-Za-z0-9_-]{16,200}$/;

export type Method = "GET" | "POST" | "DELETE";

/** The path under the swarm API for these segments and this method, or null where the proxy refuses it. */
export function swarmPath(segments: readonly string[], method: Method): string | null {
  const [first, key, third, name, ...rest] = segments;
  if (rest.length) return null;
  if (segments.length === 0) return method === "GET" ? "" : null;
  if (first === "plan" && segments.length === 1) return method === "POST" ? "/plan" : null;
  if (first !== "runs") return null;
  if (segments.length === 1) return method === "POST" ? "/runs" : null;
  if (!key || !UUID.test(key)) return null;
  const run = `/runs/${key.toLowerCase()}`;
  if (segments.length === 2) return method === "GET" || method === "DELETE" ? run : null;
  if (third === "trace" && segments.length === 3) return method === "GET" ? `${run}/trace` : null;
  if (third === "files" && segments.length === 4 && name && FILE.test(name) && !name.includes("..")) return method === "GET" ? `${run}/files/${name}` : null;
  return null;
}
