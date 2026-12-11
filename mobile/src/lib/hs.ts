// Group H&S on the phone (stage 7i, 11 Dec 2026): the Hub's "My H&S" for staff of both apps. Report
// something to any company, read and sign the policy, risk assessments, show H&S packs and toolbox talks,
// my tickets, and who's first aider on a site today. It uses the Hub's own group H&S routes (/api/hs/…),
// with the same checks as the website.

export type SignItem = { key: string; what: string; status: "sign" | "signed"; href: string; talkId: number | null };
export type MyHs = {
  me: { name: string; companyId: number | null };
  companies: { id: number; code: string; name: string }[];
  toSign: SignItem[];
  tickets: { name: string; expiresAt: string | null; state: "ok" | "expiring" | "expired" }[];
  sites: { id: number; name: string; companyId: number | null; lines: { label: string; value: string }[] }[];
  siteId: number | null;
  reported: { id: number; ref: string; kind: string; status: string; href: string; at: string }[];
};
export const HS_KEY = "hs-me";

export const REPORT_KINDS = [
  ["near_miss", "Near miss", "No one hurt, but it could have been"],
  ["accident", "Accident", "Someone was hurt"],
  ["hazard", "Hazard spotted", "Something that could hurt someone"],
  ["property_damage", "Damaged equipment", "To kit or the building"],
  ["dangerous_occurrence", "Dangerous occurrence", "e.g. a collapse, a load dropped from height"],
  ["ill_health", "Ill health", "Someone taken ill at work"],
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number][0];
export const KIND_LABEL: Record<string, string> = Object.fromEntries(REPORT_KINDS.map(([k, l]) => [k, l]));
export const STATUS_LABEL: Record<string, string> = { open: "Open", investigating: "Investigating", closed: "Closed" };

/** Where a "to sign" line opens in the app: the policy, a risk assessment or a show pack (talks sign in place). */
export function signRoute(t: SignItem): string | null {
  if (t.key.startsWith("policy")) return "/hs/policy";
  const ra = /^ra(\d+)$/.exec(t.key);
  if (ra) return `/hs/ra/${ra[1]}`;
  const pack = /^pack(\d+)$/.exec(t.key);
  if (pack) return `/hs/pack/${pack[1]}`;
  return null;
}

/** The first phone number in a site arrangement (e.g. "Sam Lee 07700 900123"), ready to ring. */
export function phoneIn(text: string): string | null {
  const m = /(\+?\d[\d ]{8,}\d)/.exec(text);
  return m ? m[1].replace(/\s/g, "") : null;
}

// Risk ratings, as the Hub scores them: likelihood × severity, banded Low / Medium / High.
export type Bands = { lowMax: number; mediumMax: number; highMax: number };
export const DEFAULT_BANDS: Bands = { lowMax: 6, mediumMax: 12, highMax: 16 };
export type Band = "low" | "medium" | "high";
export function band(l: number | null | undefined, s: number | null | undefined, b: Bands = DEFAULT_BANDS): { score: number; band: Band } | null {
  if (!l || !s || l < 1 || l > 5 || s < 1 || s > 5) return null;
  const score = l * s;
  return { score, band: score <= b.lowMax ? "low" : score <= b.mediumMax ? "medium" : "high" };
}
export const BAND_LABEL: Record<Band, string> = { low: "Low", medium: "Medium", high: "High" };

export type Hazard = {
  hazard: string; effects: string | null; likelihood: number; severity: number; controls: string | null; furtherAction: string | null;
  revisedLikelihood: number | null; revisedSeverity: number | null; actionOwner: string | null;
};
export type RaView = {
  ra: {
    id: number; ref: string; title: string; status: string; location: string | null; description: string | null; reviewDue: string | null;
    company: { name: string }; hazards: Hazard[]; assessedName: string | null; assessedAt: string | null; counterName: string | null; counterAt: string | null;
    assessedById?: number | null; packId?: number | null;
  };
  bands: Bands;
  me: { id?: number; name: string; admin?: boolean; edit?: boolean; reader: { signedAt: string | null; position: string | null } | null };
};

/** Stage 7j: can I countersign this risk assessment? The same rules as the Hub's sign route, so the
 *  button only shows when it would work: signed by the assessor, not yet countersigned, not my own,
 *  and a director (an admin) when anything is still High after controls. */
export function canCountersign(x: RaView): { ok: boolean; high: boolean } {
  const ra = x.ra;
  const high = ra.hazards.some((h) => band(h.revisedLikelihood, h.revisedSeverity, x.bands)?.band === "high");
  const ok = !!x.me.edit && !!ra.assessedAt && (ra.status === "draft" || ra.status === "current") && !(ra.counterAt && ra.status === "current")
    && ra.assessedById != null && ra.assessedById !== x.me.id && (!high || !!x.me.admin);
  return { ok, high };
}

export type PolicyView = {
  state: string;
  current: {
    id: number; number: number; statement: string | null; generalPolicy: string | null; arrangementsText: string | null;
    issuedAt: string | null; reviewDue: string | null; signedName: string | null; signedRole: string | null; fileName: string | null;
    snapshot: { roles: { title: string; who: string; covers: string | null }[] } | null;
  } | null;
  me: { readAt: string | null };
};

export type PackView = {
  pack: {
    id: number; show: string; company: string; consultant: string | null; competentQual: string | null; writtenName: string | null; writtenAt: string | null;
    reviewedName: string | null; reviewedAt: string | null; counterName: string | null; counterAt: string | null; counts: { ras: number; methods: number; cpps: number; files: number };
  };
  me: { name: string; signedAt: string | null };
};
export type PackExport = {
  ras: { ra: RaView["ra"] & { phase: string | null }; bands: Bands }[];
  methods: { ms: { id: number; number: number; title: string; steps: { title: string; detail: string; who: string }[]; ppe?: string | null } }[];
  phases: { key: string; label: string }[];
};

/** One method statement step as one line: what, how, and who does it. */
export const stepText = (s: { title: string; detail: string; who: string }) =>
  [s.title, s.detail].filter((x) => x && x.trim()).join(": ") + (s.who?.trim() ? ` (${s.who.trim()})` : "");

/** A date as "12 Mar 2027" (ticket expiry, sign-off dates). */
export const dmy = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "";
export type RaOption = { id: number; ref: string; title: string; status: string; company: string };
