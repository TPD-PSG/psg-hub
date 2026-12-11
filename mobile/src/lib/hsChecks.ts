// Group H&S checks and toolbox talks on the phone (stage 7k, 11 Dec 2026): the Hub's site checks (log one
// with photos, scan the QR label on the kit to open it, a failed one raises an action) and recording a
// toolbox talk with who was there. Uses the Hub's own /api/hs/checks and /api/hs/toolbox routes.

export type CheckStatus = "failed" | "overdue" | "due" | "first" | "ok";
export const STATUS_LABEL: Record<CheckStatus, string> = { failed: "Failed", overdue: "Overdue", due: "Due", first: "First one", ok: "OK" };
export const STATUS_TONE: Record<CheckStatus, "danger" | "warn" | "plain" | "ok"> = { failed: "danger", overdue: "danger", due: "warn", first: "plain", ok: "ok" };

export type CheckLine = {
  key: string; source: "site" | "tws" | "rentals"; id: number | null; name: string; company: string; place: string | null;
  often: string; last: string | null; lastPassed: boolean | null; due: string | null; status: CheckStatus; href: string; count?: number;
};
export type OpenAction = {
  recordId: number; checkId: number; check: string; company: string; failedAt: string; text: string;
  owner: string | null; ownerId: number | null; due: string | null; overdue: boolean; canClose: boolean;
};
export type ChecksData = {
  me: { id: number; lead: boolean; editCompanyIds: number[] };
  companies: { id: number; code: string; name: string }[];
  staff: { id: number; name: string }[];
  lines: CheckLine[];
  actions: OpenAction[];
};
export type Answer = { item: string; ok: boolean; note: string | null };
export type CheckRecord = {
  id: number; doneAt: string; byName: string; passed: boolean; notes: string | null; nextDue: string; answers: Answer[];
  photos: { id: number; name: string }[];
  action: null | { text: string | null; ownerId: number | null; owner: string | null; due: string | null; doneAt: string | null; doneBy: string | null; note: string | null; canClose: boolean };
};
export type CheckDetail = {
  me: { id: number; edit: boolean; lead: boolean };
  staff: { id: number; name: string }[];
  check: {
    id: number; name: string; place: string | null; often: string; doneBy: string | null; items: string[]; ownerId: number | null; owner: string | null;
    firstDue: string; archived: boolean; company: { id: number; code: string; name: string }; status: CheckStatus; due: string;
  };
  records: CheckRecord[];
};
export const CHECKS_KEY = "hs-checks";
export const checkKey = (id: number) => `hs-check-${id}`;

/** The check a scanned QR points at: the Hub link on a check label (…/health-safety/checks/12?log=1). */
export function checkIdFromCode(code: string): number | null {
  const m = /\/health-safety\/checks\/(\d+)(?:[/?#]|$)/.exec(code.trim());
  const id = m ? Number(m[1]) : NaN;
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** YYYY-MM-DD `n` days after a YYYY-MM-DD date. */
export function addDaysIso(isoDay: string, n: number): string {
  const d = new Date(`${isoDay}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type LogForm = {
  doneOn: string;
  passed: boolean | null; // a check with no list: passed or failed as a whole
  answers: Record<string, { ok: boolean | null; note: string }>;
  notes: string;
  actionText: string; actionOwnerId: number | null; actionDue: string;
};

/** Did it pass, from the form (null while something's still to answer). */
export function formPassed(items: string[], f: LogForm): boolean | null {
  if (!items.length) return f.passed;
  const oks = items.map((i) => f.answers[i]?.ok ?? null);
  if (oks.some((o) => o === false)) return false;
  return oks.every((o) => o === true) ? true : null;
}

/** What to send to POST /api/hs/checks/[id]/log (photos added by the screen), or what's missing. */
export function logBody(items: string[], f: LogForm): { error: string } | { json: Record<string, unknown> } {
  const passed = formPassed(items, f);
  if (!items.length && passed == null) return { error: "Did it pass?" };
  const open = items.find((i) => f.answers[i]?.ok == null);
  if (open) return { error: `Answer every line: "${open}"` };
  const json: Record<string, unknown> = { doneOn: f.doneOn, notes: f.notes.trim() || null };
  if (items.length) json.answers = items.map((item) => ({ item, ok: f.answers[item].ok, note: f.answers[item].note.trim() || null }));
  else json.passed = passed;
  if (passed === false) {
    if (!f.actionText.trim()) return { error: "It failed: say what needs doing" };
    if (!f.actionOwnerId) return { error: "It failed: who's sorting it?" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.actionDue)) return { error: "It failed: by when?" };
    Object.assign(json, { actionText: f.actionText.trim(), actionOwnerId: f.actionOwnerId, actionDue: f.actionDue });
  }
  return { json };
}

// Toolbox talks
export type ToolboxData = {
  me: { id: number; lead: boolean; editCompanyIds: number[] };
  companies: { id: number; code: string; name: string }[];
  staff: { id: number; name: string }[];
  ras: { id: number; ref: string; title: string; company: string }[];
  talks: { id: number; topic: string; place: string | null; givenOn: string; givenBy: string; company: { code: string; name: string }; attendees: { id: number; userId: number | null; name: string; signedAt: string | null }[] }[];
};
export const TOOLBOX_KEY = "hs-toolbox";

/** Other people there with no Hub login, one a line or split by commas. */
export function readNames(text: string): string[] {
  return [...new Set(text.split(/[\n,]/).map((n) => n.trim()).filter(Boolean))].slice(0, 100);
}
