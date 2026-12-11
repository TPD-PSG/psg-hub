// Rentals kit on the phone (stage 7l, 11 Dec 2026): damage at check-in, repairs and inspections (PAT,
// LOLER…). The Hub's own rentals routes do the work; these are the shapes they send back and a few
// helpers the screens share.

export type CheckState = "ok" | "soon" | "overdue" | "never" | "failed";
export const CHECK_STATE_LABEL: Record<CheckState, string> = { ok: "OK", soon: "Due soon", overdue: "Overdue", never: "Never done", failed: "Failed" };
export const CHECK_STATE_TONE: Record<CheckState, "plain" | "warn" | "ok" | "danger"> = { ok: "ok", soon: "plain", overdue: "warn", never: "warn", failed: "danger" };

export const CHECK_KINDS: Record<string, string> = { pat: "PAT test", loler: "LOLER examination", visual: "Visual inspection", service: "Service", calibration: "Calibration", other: "Other" };
export const checkName = (c: { kind: string; label: string | null }) => (c.kind === "other" ? c.label || "Other check" : `${CHECK_KINDS[c.kind] ?? c.kind}${c.label ? ` (${c.label})` : ""}`);

export const REPAIR_SOURCE: Record<string, string> = { checkin: "Came back damaged", inspection: "Failed an inspection", manual: "Reported" };
export const UNIT_STATUS: Record<string, string> = { available: "In service", repair: "In repair", lost: "Lost", retired: "Retired" };

export type RepairPhoto = { id: number; caption: string | null; createdAt: string; takenBy: { name: string } | null };
export type Repair = {
  id: number; entityId: number; unitId: number; hireId: number | null; source: string; fault: string;
  status: "open" | "fixed" | "written_off"; where: "in_house" | "supplier"; supplierName: string | null;
  sentAt: string | null; backAt: string | null; cost: number | null; workDone: string | null; chargedAmount: number | null;
  createdAt: string; closedAt: string | null;
  unit: { id: number; barcode: string; serial: string | null; status: string; product: { id: number; name: string; category: string | null } };
  hire: { id: number; number: string; title: string; status: string; clientName: string | null } | null;
  openedBy: { name: string } | null; closedBy: { name: string } | null;
  photos: RepairPhoto[];
};
export type RepairList = { open: Repair[]; closed: Repair[] };

export type UnitCheck = { checkId: number; name: string; kind: string; intervalMonths: number; state: CheckState; lastDone: string | null; passed: boolean | null; nextDue: string | null; doneBy: string | null };
export type InspectionRow = { unit: { id: number; barcode: string; status: string; location: string | null; product: { id: number; name: string; category: string | null }; outOn: string | null }; checks: (Omit<UnitCheck, "lastDone" | "nextDue"> & { lastDone: string | null; nextDue: string | null })[] };
export type Inspections = { rows: InspectionRow[]; counts: { units: number; failed: number; overdue: number; never: number; soon: number } };

export type UnitInfo = {
  unit: { id: number; barcode: string; serial: string | null; status: string; location: string | null; notes: string | null; product: { id: number; name: string; category: string | null }; outOn: { id: number; number: string; title: string } | null };
  checks: UnitCheck[];
  history: { id: number; doneAt: string | null; passed: boolean; doneBy: string; notes: string | null; kind: string; label: string | null }[];
  repairs: Repair[];
};

/** A unit on a hire, as the hire's warehouse view lists it. */
export type HireUnit = {
  id: number; outAt: string | null; backAt: string | null; condition: string | null; note: string | null;
  unit: { id: number; barcode: string; serial: string | null; product: { id: number; name: string } };
  photos: { id: number }[];
};

/** A due date in words, with the year when it isn't this year ("Sat 11 Dec 2027"). */
export function dueDay(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  const words = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).replace(",", "");
  return d.getUTCFullYear() === new Date().getFullYear() ? words : `${words} ${d.getUTCFullYear()}`;
}

export const repairsKey = (space: string) => `kit-repairs-${space}`;
export const inspectionsKey = (space: string) => `kit-inspections-${space}`;

/** The repair's state in a few words: where it is now. */
export function repairWhere(r: Pick<Repair, "status" | "where" | "supplierName" | "sentAt" | "backAt">): string {
  if (r.status === "fixed") return "Fixed";
  if (r.status === "written_off") return "Written off";
  if (r.where === "supplier") return r.backAt ? `Back from ${r.supplierName ?? "the supplier"}` : `At ${r.supplierName ?? "a supplier"}`;
  return "In house";
}

/** The worst state among a unit's checks, for a chip on a list. */
export function worstState(checks: { state: CheckState }[]): CheckState {
  const order: CheckState[] = ["failed", "overdue", "never", "soon", "ok"];
  return order.find((s) => checks.some((c) => c.state === s)) ?? "ok";
}

/** What to send when marking how a unit came back. */
export function conditionBody(f: { condition: "ok" | "damaged" | "missing"; note: string; charge: string }): { error: string } | { json: Record<string, unknown> } {
  const note = f.note.trim();
  if (f.condition === "damaged" && !note) return { error: "Say what's wrong with it" };
  const raw = f.charge.trim().replace(/^£/, "");
  if (raw && (!isFinite(Number(raw)) || Number(raw) < 0)) return { error: "The charge is a number of pounds" };
  return { json: { condition: f.condition, note: note || null, ...(raw && f.condition !== "ok" ? { charge: Number(raw) } : {}) } };
}

/** What to send when closing a repair as fixed or written off. */
export function closeBody(action: "fixed" | "write_off", f: { workDone: string; cost: string; retestBy: string }): { error: string } | { json: Record<string, unknown> } {
  const workDone = f.workDone.trim();
  if (action === "write_off" && !workDone) return { error: "Say why it can't be repaired" };
  const raw = f.cost.trim().replace(/^£/, "");
  if (raw && (!isFinite(Number(raw)) || Number(raw) < 0)) return { error: "The cost is a number of pounds" };
  return { json: { action, ...(workDone ? { workDone } : {}), ...(raw ? { cost: Number(raw) } : {}), ...(action === "fixed" && f.retestBy.trim() ? { retestBy: f.retestBy.trim() } : {}) } };
}
