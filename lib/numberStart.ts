// Where each run of numbers starts (5 Dec 2026): not at 1, so a client can't tell how many quotes,
// hires or jobs came before theirs. Each kind of number gets its own start each year, somewhere
// from 100 to 900, worked out from the kind and the year so it's the same every time it's asked.
// Numbers already used carry on from the highest one; nothing already issued changes.

function seed(kind: string, year?: number) {
  const s = `psg-hub-numbers|${kind.toUpperCase()}|${year ?? "all"}`;
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}
/** The first number for a run, e.g. startFor("H", 2026) → 437 for H-2026-437. */
export function startFor(kind: string, year?: number): number {
  return 100 + (seed(kind, year) % 801);
}

/** The next number: one after the highest used, but never below the run's start. */
export const nextInRun = (highestUsed: number, start: number) => Math.max(highestUsed + 1, start);

// ── Reference numbers (6 Dec 2026) ──────────────────────────────────────────────────────────────
// New numbers read PREFIX-YY-NNN: R-26-437 (rental hires), S-26-512 (sales quotes), and four
// digits for jobs: PM-26-4821 (production management), TWS-26-2614 (workshop builds), NR-26-…
// (haulage), J-26-… (other). Numbers already issued in the old style (H-2026-437) keep them.

/** Two-digit year: 2026 → "26". */
export const yy = (year: number) => String(year % 100).padStart(2, "0");

/** Where a run of four-digit numbers starts: somewhere from 1000 to 8999, fixed per kind and year. */
export function startFor4(kind: string, year?: number) {
  return 1000 + (seed(kind, year) % 8000);
}

/** The start of every new number for a kind in a year, e.g. "R-26-". */
export const refPrefix = (prefix: string, year: number) => `${prefix}-${yy(year)}-`;

/** The next number like R-26-437 or PM-26-4821: one after the highest used, never below the run's start. */
export function nextRef(prefix: string, year: number, digits: 3 | 4, existing: string[]) {
  const head = refPrefix(prefix, year);
  const max = existing.reduce((m, n) => (n.startsWith(head) && /^\d+$/.test(n.slice(head.length)) ? Math.max(m, Number(n.slice(head.length))) : m), 0);
  const start = digits === 4 ? startFor4(prefix, year) : startFor(prefix, year);
  return `${head}${String(nextInRun(max, start)).padStart(digits, "0")}`;
}
