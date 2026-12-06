/**
 * The request key of the run that fixes one finding of one Review. It is derived from the
 * Review's own key and the finding's id, so the page needs no record of which fixes were
 * started: it asks for each finding's key and a run either answers or is not found, on any
 * device. The same finding can then never be fixed by two runs at once, since starting it
 * twice is the same request. `attempt` gives a fix that ended without passing a new key.
 */
export async function fixKey(reviewKey: string, findingId: string, attempt = 0): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`sharednet review fix v1\n${reviewKey.toLowerCase()}\n${findingId}\n${attempt}`))).slice(0, 16);
  // The service takes only a version-4 UUID: set the version and variant bits as one has them.
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
