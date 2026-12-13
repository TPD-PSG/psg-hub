// Creating customer accounts in PSG's apps from the Hub (13 Dec 2026): demo, trial or standard accounts in
// x-over, Stage Door, Stagecycle and Nightrun. The app does the work with its own staff "create account" logic;
// the Hub asks it server to server (contract v1, docs/APPS_FEED.md). This file is the plain part: the contract's
// types, checking the app's options and replies (untrusted) and checking a staff member's form against the
// app's options before anything is sent. No fetching, no React, so Finance and others can reuse it.
// Browser-safe and importable by the tests (relative imports only).
import { safeAppUrl, type AppDef, type AppKey } from "./appsFeedCore.ts";

// ── The contract (copied from the shared contract, v1) ───────────────────────────────────────────────────
export type AccountType = "demo" | "trial" | "standard";
export type ExtraField = { key: string; label: string; type: "text" | "select"; options?: { key: string; label: string }[]; required: boolean; help?: string };
export type AccountOptions = {
  version: 1;
  app: AppKey;
  types: { key: AccountType; label: string; help: string }[]; // only types the app supports
  plans: { key: string; label: string; help?: string }[];     // [] if no plans
  planRequiredFor: AccountType[];
  discount: boolean;                // can staff set a % discount at creation?
  extraFields: ExtraField[];        // app-specific, [] if none
  note?: string;                    // one plain sentence on what happens
};
export type CreateBody = {
  type: AccountType;
  companyName: string;              // 2–120 chars
  contactName: string;              // 2–120 chars
  contactEmail: string;             // valid email; lower-cased
  plan?: string;
  discountPercent?: number;         // 0–100 integer, only if options.discount
  extra?: Record<string, string>;
  requestedBy: string;              // filled by the Hub server from the database, never from the browser
  requestId: string;                // UUID from the browser, the same for a repeat of the same form (idempotent)
};
/** What the browser sends the Hub: everything but requestedBy. */
export type ClientCreateBody = Omit<CreateBody, "requestedBy">;
export type CreateOk = { ok: true; id: string; name: string; type: string; url: string; invited: boolean; message: string };
export type CreateErr = { ok: false; error: string; field?: string };
export type CreateReply = CreateOk | CreateErr;

export const ACCOUNT_TYPES: AccountType[] = ["demo", "trial", "standard"];
export const OPTIONS_PATH = "/api/integrations/psg-hub/accounts/options";
export const ACCOUNTS_PATH = "/api/integrations/psg-hub/accounts";
export const MAX_BODY_BYTES = 10_000;
/** The form's own fields, for putting an error next to the right one. Extra fields are "extra.<key>". */
export const BASE_FIELDS = ["type", "companyName", "contactName", "contactEmail", "plan", "discountPercent"] as const;

/** The admin token's env name for an app: APPS_ADMIN_TOKEN_<SUFFIX> (separate from the feed's token). */
export const adminTokenEnv = (app: AppDef) => `APPS_ADMIN_TOKEN_${app.env}`;

// ── Small checks ─────────────────────────────────────────────────────────────────────────────────────────
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max = 200): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\p{Cc}/gu, " ").trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
};
const KEY_RE = /^[A-Za-z0-9_.-]{1,60}$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export const isEmail = (v: string) => v.length <= 254 && /^[^\s@"<>(),;:\\[\]]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(v);

// ── Checking the app's options (untrusted: only what matches the contract gets through) ─────────────────
export function parseOptions(raw: unknown, app: AppDef): AccountOptions | null {
  const o = obj(raw);
  if (!o || o.version !== 1 || o.app !== app.key) return null;
  const types: AccountOptions["types"] = [];
  for (const r of Array.isArray(o.types) ? o.types.slice(0, 3) : []) {
    const t = obj(r);
    const key = ACCOUNT_TYPES.find(k => k === t?.key);
    if (!t || !key || types.some(x => x.key === key)) continue;
    types.push({ key, label: text(t.label, 40) ?? key, help: text(t.help, 300) ?? "" });
  }
  if (!types.length) return null;
  const plans: AccountOptions["plans"] = [];
  for (const r of Array.isArray(o.plans) ? o.plans.slice(0, 30) : []) {
    const p = obj(r);
    const key = typeof p?.key === "string" && KEY_RE.test(p.key) ? p.key : null;
    if (!p || !key || plans.some(x => x.key === key)) continue;
    const help = text(p.help, 300);
    plans.push({ key, label: text(p.label, 60) ?? key, ...(help ? { help } : {}) });
  }
  const planRequiredFor = plans.length ? ACCOUNT_TYPES.filter(k => Array.isArray(o.planRequiredFor) && o.planRequiredFor.includes(k)) : [];
  const extraFields: ExtraField[] = [];
  for (const r of Array.isArray(o.extraFields) ? o.extraFields.slice(0, 10) : []) {
    const f = obj(r);
    const key = typeof f?.key === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(f.key) ? f.key : null;
    const label = text(f?.label, 60);
    if (!f || !key || !label || extraFields.some(x => x.key === key)) continue;
    const help = text(f.help, 300);
    if (f.type === "select") {
      const options = (Array.isArray(f.options) ? f.options.slice(0, 50) : []).flatMap(x => {
        const op = obj(x);
        const k = typeof op?.key === "string" && KEY_RE.test(op.key) ? op.key : null;
        return k ? [{ key: k, label: text(op?.label, 80) ?? k }] : [];
      });
      if (!options.length) continue;
      extraFields.push({ key, label, type: "select", options, required: f.required === true, ...(help ? { help } : {}) });
    } else if (f.type === "text") {
      extraFields.push({ key, label, type: "text", required: f.required === true, ...(help ? { help } : {}) });
    }
  }
  const note = text(o.note, 300);
  return { version: 1, app: app.key, types, plans, planRequiredFor, discount: o.discount === true, extraFields, ...(note ? { note } : {}) };
}

// ── Checking the form before it goes to the app ──────────────────────────────────────────────────────────
export type Checked = { ok: true; body: ClientCreateBody } | { ok: false; error: string; field?: string };
const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim() : "");

/** The browser's form, checked against the app's own options. Only known fields come through, tidied. */
export function checkCreateBody(raw: unknown, options: AccountOptions): Checked {
  const b = obj(raw);
  if (!b) return { ok: false, error: "Nothing was sent" };
  if (!isUuid(b.requestId)) return { ok: false, error: "The form is out of date: close it and open it again" };
  const type = options.types.find(t => t.key === b.type)?.key;
  if (!type) return { ok: false, error: "Choose a type of account", field: "type" };
  const companyName = clean(b.companyName), contactName = clean(b.contactName), contactEmail = clean(b.contactEmail).toLowerCase();
  if (companyName.length < 2 || companyName.length > 120) return { ok: false, error: "The company name needs 2 to 120 characters", field: "companyName" };
  if (contactName.length < 2 || contactName.length > 120) return { ok: false, error: "The contact name needs 2 to 120 characters", field: "contactName" };
  if (!isEmail(contactEmail)) return { ok: false, error: "Enter the contact's email address", field: "contactEmail" };
  const body: ClientCreateBody = { type, companyName, contactName, contactEmail, requestId: b.requestId };

  const plan = clean(b.plan);
  if (options.plans.length) {
    if (plan && !options.plans.some(p => p.key === plan)) return { ok: false, error: "Choose one of the plans", field: "plan" };
    if (!plan && options.planRequiredFor.includes(type)) return { ok: false, error: "Choose a plan for this type of account", field: "plan" };
    if (plan) body.plan = plan;
  } else if (plan) return { ok: false, error: "This app has no plans to choose", field: "plan" };

  const d = b.discountPercent;
  if (d !== undefined && d !== null && d !== "") {
    if (!options.discount) return { ok: false, error: "This app doesn't take a discount when the account is created", field: "discountPercent" };
    const n = typeof d === "number" ? d : typeof d === "string" && /^\d{1,3}$/.test(d.trim()) ? Number(d) : NaN;
    if (!Number.isInteger(n) || n < 0 || n > 100) return { ok: false, error: "The discount is a whole number from 0 to 100", field: "discountPercent" };
    body.discountPercent = n;
  }

  const rawExtra = obj(b.extra) ?? {};
  const extra: Record<string, string> = {};
  for (const f of options.extraFields) {
    const v = clean(rawExtra[f.key]);
    const field = `extra.${f.key}`;
    if (!v) {
      if (f.required) return { ok: false, error: `${f.label} is needed`, field };
      continue;
    }
    if (v.length > 200) return { ok: false, error: `${f.label} is too long (200 characters at most)`, field };
    if (f.type === "select" && !f.options?.some(o => o.key === v)) return { ok: false, error: `Choose one of the options for ${f.label}`, field };
    extra[f.key] = v;
  }
  if (Object.keys(extra).length) body.extra = extra;
  return { ok: true, body };
}

/** "Toby Davis (toby@…)": who asked, for the app's own notes. From the database, never from the browser. */
export function requestedByOf(u: { name?: string | null; email?: string | null; id: number }): string {
  const name = clean(u.name).slice(0, 80), email = clean(u.email).slice(0, 120);
  return (name && email ? `${name} (${email})` : name || email || `PSG Hub user #${u.id}`) + " via PSG Hub";
}

// ── Checking the app's reply to a create (untrusted) ─────────────────────────────────────────────────────
/** A field name the form knows, or undefined. The app may say "venue" or "extra.venue" for an extra field. */
export function knownField(v: unknown, options: AccountOptions | null): string | undefined {
  if (typeof v !== "string") return undefined;
  if ((BASE_FIELDS as readonly string[]).includes(v)) return v;
  const key = v.startsWith("extra.") ? v.slice(6) : v;
  return options?.extraFields.some(f => f.key === key) ? `extra.${key}` : undefined;
}

/** The app's answer to a create, as the contract says. Only plain text gets through; the link only if it's
 *  https:// on that app's own site. Anything else becomes a plain error. */
export function parseCreateReply(raw: unknown, app: AppDef, status: number, options: AccountOptions | null): CreateReply {
  const o = obj(raw);
  if (o?.ok === true && status >= 200 && status < 300) {
    const id = text(o.id, 100);
    if (id) {
      return {
        ok: true, id,
        name: text(o.name, 120) ?? "",
        type: text(o.type, 20) ?? "",
        url: safeAppUrl(o.url, app) ?? "",
        invited: o.invited === true,
        message: text(o.message, 300) ?? "Account created.",
      };
    }
  }
  const error = text(o?.error, 300) ?? text(o?.message, 300);
  const field = knownField(o?.field, options);
  if (status === 401 || status === 403) return { ok: false, error: `${app.name} refused the Hub's token (${status})` };
  if (status === 503) return { ok: false, error: `${app.name} isn't set up for creating accounts yet (503)` };
  if (error && status >= 400 && status < 500) return { ok: false, error, ...(field ? { field } : {}) };
  if (status >= 200 && status < 300) return { ok: false, error: `${app.name} sent a reply the Hub couldn't read. Check in ${app.name} whether the account was made before trying again.` };
  return { ok: false, error: `${app.name} couldn't create the account (it returned ${status}). Check in ${app.name} before trying again.` };
}
