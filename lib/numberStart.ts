// Where each run of numbers starts (5 Dec 2026): not at 1, so a client can't tell how many quotes,
// hires or jobs came before theirs. Each kind of number gets its own start each year, somewhere
// from 100 to 900, worked out from the kind and the year so it's the same every time it's asked.
// Numbers already used carry on from the highest one; nothing already issued changes.

/** The first number for a run, e.g. startFor("H", 2026) → 437 for H-2026-437. */
export function startFor(kind: string, year?: number): number {
  const s = `psg-hub-numbers|${kind.toUpperCase()}|${year ?? "all"}`;
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 100 + (h % 801);
}

/** The next number: one after the highest used, but never below the run's start. */
export const nextInRun = (highestUsed: number, start: number) => Math.max(highestUsed + 1, start);
