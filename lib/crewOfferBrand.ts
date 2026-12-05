// Branding for a crew member's offer link (6 Dec 2026). Alias-free so tests can import it.

export type Brandable = { name: string; phone: string | null; color?: string | null; logoMime?: string | null };
const PSG_NAVY = "#0d1266";

/** Whose work it is (6 Dec 2026): the hire's company, else the show's, else PSG. The page wears its
 *  logo and colour; with no company it's PSG's own logo. */
export function brandFor(job: { hire: { entity: Brandable } | null; production: { entity?: Brandable | null } | null }) {
  const e = job.hire?.entity ?? job.production?.entity ?? null;
  const color = e?.color && /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : PSG_NAVY;
  return { name: e?.name ?? "Production Solutions Group", color, logo: e ? (e.logoMime ? "company" : null) : "psg", phone: e?.phone ?? null };
}

