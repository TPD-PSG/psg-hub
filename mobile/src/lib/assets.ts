// Assets on the phone (stage 11a, 19 Dec 2026): company kit that isn't for hire (laptops, phones, tools,
// machines, PPE…), from the Hub's Assets register. Words and shapes as the Hub's own (lib/assetsCore,
// lib/assetChecksCore). PSG and TWS staff only, as on the website.
export const ASSET_TYPES: Record<string, string> = { it: "IT", machine: "Workshop machine", power_tool: "Power tool", office: "Office", ppe: "PPE", vehicle: "Vehicle", other: "Other" };
export const ASSET_STATUS: Record<string, { label: string; tone: "plain" | "warn" | "ok" | "danger" }> = {
  in_use: { label: "In use", tone: "ok" },
  spare: { label: "Spare", tone: "plain" },
  repair: { label: "In repair", tone: "warn" },
  lost: { label: "Lost or stolen", tone: "danger" },
  disposed: { label: "Disposed", tone: "plain" },
  moved: { label: "Moved to Kit and stock", tone: "plain" },
};
export const CHECK_STATUS: Record<string, { label: string; tone: "plain" | "warn" | "ok" | "danger" }> = {
  failed: { label: "Failed: don't use", tone: "danger" },
  overdue: { label: "Overdue", tone: "danger" },
  due: { label: "Due soon", tone: "warn" },
  never: { label: "Needs its first record", tone: "warn" },
  ok: { label: "OK", tone: "ok" },
};

/** A label's QR holds the Hub address /k/A-1628; a typed number may be lower case. */
export function assetCodeFrom(raw: string) {
  const s = raw.trim();
  const m = /\/k\/([^/?#\s]+)/.exec(s);
  const code = m ? decodeURIComponent(m[1]) : s;
  return code.trim().toUpperCase();
}

export type Holder = { id: number; userId: number | null; personName: string; issuedAt: string; signedAt: string | null; dueBack: string | null; cage: boolean };
export type AssetRow = {
  id: number; number: string; type: string; name: string; make: string | null; model: string | null; serial: string | null;
  location: string | null; status: string; warrantyEnd: string | null; boughtAt: string | null; cost: number | null; notes: string | null;
  entity: { id: number; name: string; shortName: string | null };
  files: { id: number; kind: string; name: string; mime: string; createdAt: string }[];
  issues: Holder[];
  outs: { id: number; site: string | null; dueBack: string | null; outAt: string; production: { id: number; name: string } | null }[];
};
export type AssetEvent = { id: number; kind: string; text: string; userName: string | null; at: string };
export type AssetOne = { asset: AssetRow; events: AssetEvent[]; me: number | null };
export type AssetList = { assets: AssetRow[]; counts: Record<string, number> };
export type AssetCheck = { id: number; name: string; status: string; due: string | null; intervalMonths: number; records: { id: number; doneAt: string; passed: boolean; doneBy: string | null; notes: string | null }[] };
export type MyKit = {
  kit: { id: number; issuedAt: string; issuedByName: string | null; dueBack: string | null; notes: string | null; signedAt: string | null; cage: boolean; policy: { version: number } | null;
    asset: { id: number; number: string; name: string; type: string; make: string | null; model: string | null; serial: string | null; entity: { name: string; shortName: string | null } } }[];
  policy: { version: number; text: string; publishedAt: string | null };
};

export const makeModel = (a: { make: string | null; model: string | null }) => [a.make, a.model].filter(Boolean).join(" ");
export const company = (e: { name: string; shortName: string | null }) => e.shortName || e.name;

/** Who has it or where it is, in a few words. */
export function whereText(a: AssetRow) {
  const out = a.outs[0];
  if (out) return `Out on ${out.production?.name ?? out.site ?? "a show"}`;
  const h = a.issues[0];
  if (h) return `${h.cage ? "Signed out of the cage by " : "With "}${h.personName}${h.signedAt ? "" : " (not signed yet)"}`;
  return a.location ? `At ${a.location}` : null;
}

/** "Sat 19 Dec" this year; "19 Dec 2027" for another year (check due dates are often a year away). */
export function assetDay(d: Date | string) {
  const x = new Date(d);
  return x.getFullYear() === new Date().getFullYear()
    ? x.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })
    : x.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// Stage 11b: out on shows, the stock check, the TWS tool cage.
export type ScanResult = { number: string; ok: boolean; name?: string; message: string };
export type OutRow = {
  id: number; site: string | null; outAt: string; outByName: string | null; dueBack: string | null; backAt: string | null; backByName: string | null; backNotes: string | null;
  production: { id: number; name: string } | null; asset: { id: number; number: string; name: string; type: string }; where: string; overdue: boolean;
};
export type OutPage = { out: OutRow[]; shows: { id: number; name: string; startDate: string | null; endDate: string | null }[] };
export type CountSummary = { id: number; name: string; entityId: number | null; status: "counting" | "closed"; startedAt: string; startedByName: string | null; closedAt: string | null };
export type CountList = { list: CountSummary[]; canRun: boolean; companies: { id: number; name: string }[] };
export type CountView = {
  count: CountSummary & { closedByName: string | null };
  expected: number; found: number; extra: number; canRun: boolean;
  groups: { name: string; expected: number; found: number; items: { id: number; number: string; name: string; found: boolean; note: string | null }[] }[];
  missing: { id: number; number: string; name: string; location: string | null; status: string; found: boolean }[];
};
export type CountScan = ScanResult & { wrongPlace?: string | null };
export type CageOut = { entityId: number | null; out: { id: number; personName: string; issuedAt: string; asset: { id: number; number: string; name: string } }[] };
