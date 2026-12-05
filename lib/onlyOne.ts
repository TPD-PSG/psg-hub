// One at a time (round 4 audit, 5 Dec 2026): a double click, a retry or two people at once mustn't run
// the same "check, then create" twice. The Hub runs as one server, so an in-memory lock per key is
// enough; the second caller is told it's already under way instead of making a duplicate.
const running = new Set<string>();

export async function onlyOne<T>(key: string, work: () => Promise<T>, busy: () => T): Promise<T> {
  if (running.has(key)) return busy();
  running.add(key);
  try { return await work(); } finally { running.delete(key); }
}
