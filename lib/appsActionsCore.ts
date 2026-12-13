// Acting in PSG's apps from the Hub (13 Dec 2026, contract v1 wave 2): an inbox item's detail and its actions,
// customer look-up across the apps, an account's detail and actions, and signing in to help when the customer
// allows it. This file is the plain part: the contract's types, checking every reply (untrusted) and checking a
// staff member's action against what the app said can be done, before anything is sent. No fetching, no React.
// Browser-safe and importable by the tests (relative imports only).
import { APPS, isBuilding, safeAppUrl, type AppDef, type AppKey } from "./appsFeedCore.ts";
import { isUuid } from "./appsAccountsCore.ts";

// ── The contract (copied from the shared contract, wave 2) ───────────────────────────────────────────────
export type ActionField = { key: string; label: string; type: "text" | "select" | "number" | "date"; options?: { key: string; label: string }[]; required: boolean };
export type ActionDef = { key: string; label: string; needsText?: boolean; textLabel?: string; danger?: boolean; fields?: ActionField[] };
export type ThreadEntry = { from: "customer" | "staff"; name: string; at: string; text: string };
export type ItemDetail = { id: string; kind: string; title: string; status: string; from?: string; createdAt: string; url: string; body?: string; thread?: ThreadEntry[]; actions: ActionDef[] };
export type ActionBody = { action: string; target: string; text?: string; values?: Record<string, string>; requestedBy: string; requestId: string };
/** What the browser sends the Hub: everything but requestedBy. */
export type ClientActionBody = Omit<ActionBody, "requestedBy">;
export type ActionOk = { ok: true; message: string; status?: string };
export type ActionErr = { ok: false; error: string; field?: string };
export type ActionReply = ActionOk | ActionErr;
export type Person = { name: string; email: string; role?: string };
export type LookupHit = { id: string; name: string; type: string; plan?: string; recurringPence?: number | null; createdAt: string; openItems: number; url: string; matchedPeople?: Person[] };
export type Bill = { id: string; period: string; status: string; totalPence: number; url?: string };
export type AccountItem = { id: string; kind: string; title: string; status: string; createdAt: string; url: string };
export type AccountDetail = LookupHit & { contacts: Person[]; trialEndsAt?: string | null; suspended: boolean; suspendedReason?: string | null; bills: Bill[]; items: AccountItem[]; actions: ActionDef[]; supportAccess: { allowed: boolean; until?: string | null } };
export type SupportSessionOk = { ok: true; url: string; expiresAt: string };

export const ITEM_PATH = (id: string) => `/api/integrations/psg-hub/items/${encodeURIComponent(id)}`;
export const ACTIONS_PATH = "/api/integrations/psg-hub/actions";
export const LOOKUP_PATH = (q: string) => `/api/integrations/psg-hub/lookup?q=${encodeURIComponent(q)}`;
export const ACCOUNT_PATH = (id: string) => `/api/integrations/psg-hub/accounts/${encodeURIComponent(id)}`;
export const SUPPORT_SESSION_PATH = "/api/integrations/psg-hub/support-session";

// ── Small checks ─────────────────────────────────────────────────────────────────────────────────────────
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
/** Plain text, control characters out (new lines kept where `lines`), trimmed and cut to `max`. */
const text = (v: unknown, max = 200, lines = false): string | null => {
  if (typeof v !== "string") return null;
  const s = (lines ? v.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, " ") : v.replace(/\p{Cc}/gu, " ")).trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
};
const isoDate = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const KEY_RE = /^[A-Za-z0-9_.:-]{1,60}$/;
/** An item or account id as the apps write them ("ticket-1042", "account-17"): safe to put in a path. */
export const isTargetId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_.:-]{1,100}$/.test(v);
export const accountIdOf = (target: string) => (target.startsWith("account-") ? target.slice(8) : target);
const keyed = (v: unknown) => (typeof v === "string" && KEY_RE.test(v) ? v : null);

// ── Checking replies (untrusted) ─────────────────────────────────────────────────────────────────────────
function parseFields(raw: unknown): ActionField[] {
  const out: ActionField[] = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, 8) : []) {
    const f = obj(r);
    const key = keyed(f?.key), label = text(f?.label, 60);
    const type = (["text", "select", "number", "date"] as const).find(t => t === f?.type);
    if (!f || !key || !label || !type || out.some(x => x.key === key)) continue;
    if (type === "select") {
      const options = (Array.isArray(f.options) ? f.options.slice(0, 50) : []).flatMap(x => { const o = obj(x); const k = keyed(o?.key); return k ? [{ key: k, label: text(o?.label, 80) ?? k }] : []; });
      if (!options.length) continue;
      out.push({ key, label, type, options, required: f.required === true });
    } else out.push({ key, label, type, required: f.required === true });
  }
  return out;
}

export function parseActions(raw: unknown): ActionDef[] {
  const out: ActionDef[] = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, 12) : []) {
    const a = obj(r);
    const key = keyed(a?.key), label = text(a?.label, 60);
    if (!a || !key || !label || out.some(x => x.key === key)) continue;
    const fields = parseFields(a.fields), textLabel = text(a.textLabel, 80);
    out.push({ key, label, ...(a.needsText === true ? { needsText: true } : {}), ...(textLabel ? { textLabel } : {}), ...(a.danger === true ? { danger: true } : {}), ...(fields.length ? { fields } : {}) });
  }
  return out;
}

export function parseItemDetail(raw: unknown, app: AppDef): ItemDetail | null {
  const o = obj(raw);
  const id = text(o?.id, 100), title = text(o?.title, 300), createdAt = isoDate(o?.createdAt);
  if (!o || !id || !title || !createdAt) return null;
  const thread = (Array.isArray(o.thread) ? o.thread.slice(-30) : []).flatMap((r): ThreadEntry[] => {
    const t = obj(r);
    const from: ThreadEntry["from"] | null = t?.from === "customer" ? "customer" : t?.from === "staff" ? "staff" : null;
    const body = text(t?.text, 4000, true), at = isoDate(t?.at);
    return t && from && body && at ? [{ from, name: text(t.name, 120) ?? (from === "staff" ? "PSG" : "Customer"), at, text: body }] : [];
  });
  const body = text(o.body, 4000, true), from = text(o.from, 120);
  return {
    id, kind: text(o.kind, 30) ?? "", title, status: text(o.status, 60) ?? "", ...(from ? { from } : {}), createdAt,
    url: safeAppUrl(o.url, app) ?? "", ...(body ? { body } : {}), ...(thread.length ? { thread } : {}), actions: parseActions(o.actions),
  };
}

function parsePeople(raw: unknown, max: number): Person[] {
  return (Array.isArray(raw) ? raw.slice(0, max) : []).flatMap(r => {
    const p = obj(r);
    const name = text(p?.name, 120) ?? "", email = text(p?.email, 254) ?? "", role = text(p?.role, 60);
    return p && (name || email) ? [{ name, email, ...(role ? { role } : {}) }] : [];
  });
}

export function parseLookupHit(raw: unknown, app: AppDef): LookupHit | null {
  const o = obj(raw);
  const id = isTargetId(o?.id) ? (o!.id as string) : null, name = text(o?.name, 120);
  if (!o || !id || !name) return null;
  const plan = text(o.plan, 60), people = parsePeople(o.matchedPeople, 5);
  return {
    id, name, type: text(o.type, 30) ?? "", ...(plan ? { plan } : {}),
    recurringPence: typeof o.recurringPence === "number" && Number.isFinite(o.recurringPence) ? Math.round(o.recurringPence) : null,
    createdAt: isoDate(o.createdAt) ?? "", openItems: typeof o.openItems === "number" && Number.isFinite(o.openItems) ? Math.max(0, Math.round(o.openItems)) : 0,
    url: safeAppUrl(o.url, app) ?? "", ...(people.length ? { matchedPeople: people } : {}),
  };
}

export function parseLookup(raw: unknown, app: AppDef): LookupHit[] {
  const list = Array.isArray(raw) ? raw : Array.isArray(obj(raw)?.hits) ? (obj(raw)!.hits as unknown[]) : Array.isArray(obj(raw)?.results) ? (obj(raw)!.results as unknown[]) : [];
  const seen = new Set<string>();
  return list.slice(0, 20).flatMap(r => { const h = parseLookupHit(r, app); if (!h || seen.has(h.id)) return []; seen.add(h.id); return [h]; });
}

export function parseAccountDetail(raw: unknown, app: AppDef): AccountDetail | null {
  const hit = parseLookupHit(raw, app);
  const o = obj(raw);
  if (!hit || !o) return null;
  const bills = (Array.isArray(o.bills) ? o.bills.slice(0, 12) : []).flatMap(r => {
    const b = obj(r);
    const id = text(b?.id, 100);
    if (!b || !id || typeof b.totalPence !== "number" || !Number.isFinite(b.totalPence)) return [];
    const url = safeAppUrl(b.url, app);
    return [{ id, period: text(b.period, 40) ?? "", status: text(b.status, 30) ?? "", totalPence: Math.round(b.totalPence), ...(url ? { url } : {}) }];
  });
  const items = (Array.isArray(o.items) ? o.items.slice(0, 50) : []).flatMap(r => {
    const i = obj(r);
    const id = text(i?.id, 100), title = text(i?.title, 300);
    return i && id && title ? [{ id, kind: text(i.kind, 30) ?? "", title, status: text(i.status, 60) ?? "", createdAt: isoDate(i.createdAt) ?? "", url: safeAppUrl(i.url, app) ?? "" }] : [];
  });
  const sa = obj(o.supportAccess) ?? {};
  return {
    ...hit, contacts: parsePeople(o.contacts, 10), trialEndsAt: isoDate(o.trialEndsAt), suspended: o.suspended === true,
    suspendedReason: text(o.suspendedReason, 300), bills, items, actions: parseActions(o.actions),
    supportAccess: { allowed: sa.allowed === true, until: isoDate(sa.until) },
  };
}

/** The app's answer to an action: only plain text gets through. */
export function parseActionReply(raw: unknown, app: AppDef, status: number, fields: string[]): ActionReply {
  const o = obj(raw);
  if (o?.ok === true && status >= 200 && status < 300) {
    const st = text(o.status, 60);
    return { ok: true, message: text(o.message, 300) ?? "Done.", ...(st ? { status: st } : {}) };
  }
  if (status === 401 || status === 403) return { ok: false, error: `${app.name} refused the Hub's token (${status})` };
  if (status === 503) return { ok: false, error: `${app.name} isn't set up for this yet (503)` };
  const error = text(o?.error, 300);
  const field = typeof o?.field === "string" && (o.field === "text" || fields.includes(o.field)) ? o.field : undefined;
  if (error && status >= 400 && status < 500) return { ok: false, error, ...(field ? { field } : {}) };
  if (status >= 200 && status < 300) return { ok: false, error: `${app.name} sent a reply the Hub couldn't read. Check in ${app.name} before trying again.` };
  return { ok: false, error: `${app.name} couldn't do that (it returned ${status}). Check in ${app.name} before trying again.` };
}

/** The app's answer to a support sign-in: the link only if it's https:// on the app's own site. */
export function parseSupportReply(raw: unknown, app: AppDef, status: number): SupportSessionOk | ActionErr {
  const o = obj(raw);
  if (o?.ok === true && status >= 200 && status < 300) {
    const url = safeAppUrl(o.url, app);
    if (url) return { ok: true, url, expiresAt: isoDate(o.expiresAt) ?? "" };
    return { ok: false, error: `${app.name} sent a sign-in link the Hub won't open (not on ${app.host})` };
  }
  const r = parseActionReply(raw, app, status, ["reason"]);
  return r.ok ? { ok: false, error: `${app.name} sent a reply the Hub couldn't read` } : r;
}

// ── Checking an action before it goes to the app ─────────────────────────────────────────────────────────
const clean = (v: unknown, lines = false): string => (typeof v === "string" ? (lines ? v.replace(/\r\n?/g, "\n").replace(/[^\P{Cc}\n]/gu, " ") : v.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ")).trim() : "");

/** The browser's action, checked against the actions the app offers for that item or account right now. */
export function checkActionBody(raw: unknown, offered: ActionDef[], target: string): { ok: true; body: ClientActionBody; def: ActionDef } | { ok: false; error: string; field?: string } {
  const b = obj(raw);
  if (!b) return { ok: false, error: "Nothing was sent" };
  if (!isUuid(b.requestId)) return { ok: false, error: "The page is out of date: reload it and try again" };
  const def = offered.find(a => a.key === b.action);
  if (!def) return { ok: false, error: "That can't be done to this any more: reload to see what can" };
  const body: ClientActionBody = { action: def.key, target, requestId: b.requestId };
  const t = clean(b.text, true);
  if (def.needsText && !t) return { ok: false, error: `${def.textLabel ?? "Some text"} is needed`, field: "text" };
  if (t.length > 4000) return { ok: false, error: "That's too long (4,000 characters at most)", field: "text" };
  if (t) body.text = t;
  const rawValues = obj(b.values) ?? {};
  const values: Record<string, string> = {};
  for (const f of def.fields ?? []) {
    const v = clean(rawValues[f.key]);
    if (!v) { if (f.required) return { ok: false, error: `${f.label} is needed`, field: f.key }; continue; }
    if (v.length > 200) return { ok: false, error: `${f.label} is too long`, field: f.key };
    if (f.type === "select" && !f.options?.some(o => o.key === v)) return { ok: false, error: `Choose one of the options for ${f.label}`, field: f.key };
    if (f.type === "number" && !/^-?\d+(\.\d+)?$/.test(v)) return { ok: false, error: `${f.label} is a number`, field: f.key };
    if (f.type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)))) return { ok: false, error: `${f.label} is a date`, field: f.key };
    values[f.key] = v;
  }
  if (Object.keys(values).length) body.values = values;
  return { ok: true, body, def };
}

/** A support sign-in: a reason (1–300 characters) and a fresh requestId. */
export function checkSupportBody(raw: unknown): { ok: true; reason: string; requestId: string } | { ok: false; error: string; field?: string } {
  const b = obj(raw);
  if (!b || !isUuid(b.requestId)) return { ok: false, error: "The page is out of date: reload it and try again" };
  const reason = clean(b.reason);
  if (!reason) return { ok: false, error: "Say why you're signing in", field: "reason" };
  if (reason.length > 300) return { ok: false, error: "The reason is too long (300 characters at most)", field: "reason" };
  return { ok: true, reason, requestId: b.requestId };
}

/** A search the apps will take: 2–100 characters, tidied. */
export function lookupQuery(v: unknown): string | null {
  const q = clean(v);
  return q.length >= 2 && q.length <= 100 ? q : null;
}

// ── Look-up across the apps ──────────────────────────────────────────────────────────────────────────────
export type AppLookup = { key: AppKey; name: string; colour: string } & ({ ok: true; hits: LookupHit[] } | { ok: false; reason: string });
export type CrossMatch = { label: string; by: "email" | "company"; hits: { app: AppKey; appName: string; colour: string; hit: LookupHit }[] };

const normCompany = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\b(ltd|limited|llp|plc|inc|the)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** The same customer in more than one app: grouped by a matched person's email, else by company name. */
export function crossMatches(results: AppLookup[]): CrossMatch[] {
  const groups = new Map<string, CrossMatch>();
  const add = (key: string, label: string, by: CrossMatch["by"], r: AppLookup, hit: LookupHit) => {
    const g = groups.get(key) ?? { label, by, hits: [] };
    if (!g.hits.some(h => h.app === r.key && h.hit.id === hit.id)) g.hits.push({ app: r.key, appName: r.name, colour: r.colour, hit });
    groups.set(key, g);
  };
  for (const r of results) {
    if (!r.ok) continue;
    for (const hit of r.hits) {
      for (const p of hit.matchedPeople ?? []) if (p.email) add(`e:${p.email.toLowerCase()}`, p.email.toLowerCase(), "email", r, hit);
      const c = normCompany(hit.name);
      if (c) add(`c:${c}`, hit.name, "company", r, hit);
    }
  }
  // Only what's in more than one app; an email match is shown before a company one, and a group that's
  // just a copy of another (same accounts) once
  const out: CrossMatch[] = [];
  const sig = (g: CrossMatch) => g.hits.map(h => `${h.app}:${h.hit.id}`).sort().join("|");
  const seen = new Set<string>();
  for (const g of [...groups.values()].sort((a, b) => (a.by === b.by ? 0 : a.by === "email" ? -1 : 1))) {
    if (new Set(g.hits.map(h => h.app)).size < 2 || seen.has(sig(g))) continue;
    seen.add(sig(g));
    out.push(g);
  }
  return out;
}

export const appOf = (key: string): AppDef | null => APPS.find(a => a.key === key && !isBuilding(a)) ?? null;
