// Audit log wording (14 Dec 2026): turns a before/after into a short line in plain words. No database here,
// so tests can import it directly.

type Plain = string | number | boolean | null | undefined | Date;

const show = (v: Plain): string => {
  if (v === null || v === undefined || v === "") return "blank";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("en-GB") : v.toLocaleString("en-GB", { maximumFractionDigits: 2 });
  const s = String(v);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

const same = (a: Plain, b: Plain) => {
  const n = (v: Plain) => (v === "" || v === undefined ? null : v instanceof Date ? v.toISOString() : v);
  return n(a) === n(b);
};

/**
 * "budget £1,000 → £1,500; description Hire → Hire and crew". Only fields that changed, in the order given;
 * labels name the fields. Money fields (listed in money) are shown with £.
 */
export function describeChanges(before: Record<string, Plain>, after: Record<string, Plain>, labels: Record<string, string>, money: string[] = []): string {
  const out: string[] = [];
  for (const [k, label] of Object.entries(labels)) {
    if (!(k in after)) continue;
    if (same(before[k], after[k])) continue;
    const f = (v: Plain) => (money.includes(k) && typeof v === "number" ? `£${v.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}` : show(v));
    out.push(`${label} ${f(before[k])} → ${f(after[k])}`);
  }
  return out.join("; ");
}

type Perms = { modules?: string[]; allProductions?: boolean; entityIds?: number[]; hiddenSections?: string[]; [k: string]: unknown };

const parse = (raw: string | null | undefined): Perms => {
  try { const p = raw ? JSON.parse(raw) : {}; return p && typeof p === "object" ? p : {}; } catch { return {}; }
};

/** What changed in someone's permissions, in words. Empty when nothing did. */
export function permissionChanges(beforeRaw: string | null | undefined, afterRaw: string | null | undefined, entityName: (id: number) => string = id => `company ${id}`): string {
  const a = parse(beforeRaw), b = parse(afterRaw);
  const out: string[] = [];
  const diff = (x: unknown[] = [], y: unknown[] = []) => ({ added: y.filter(v => !x.includes(v)), removed: x.filter(v => !y.includes(v)) });
  const m = diff(a.modules ?? [], b.modules ?? []);
  if (m.added.length) out.push(`areas added: ${m.added.join(", ")}`);
  if (m.removed.length) out.push(`areas removed: ${m.removed.join(", ")}`);
  if (!!a.allProductions !== !!b.allProductions) out.push(b.allProductions ? "now sees all productions" : "now sees only their own productions");
  const e = diff(a.entityIds ?? [], b.entityIds ?? []);
  if ((a.entityIds?.length ?? 0) === 0 && (b.entityIds?.length ?? 0) > 0) out.push(`limited to ${(b.entityIds ?? []).map(entityName).join(", ")}`);
  else if ((a.entityIds?.length ?? 0) > 0 && (b.entityIds?.length ?? 0) === 0) out.push("no longer limited to certain companies");
  else {
    if (e.added.length) out.push(`companies added: ${(e.added as number[]).map(entityName).join(", ")}`);
    if (e.removed.length) out.push(`companies removed: ${(e.removed as number[]).map(entityName).join(", ")}`);
  }
  const h = diff(a.hiddenSections ?? [], b.hiddenSections ?? []);
  if (h.added.length) out.push(`hidden: ${h.added.join(", ")}`);
  if (h.removed.length) out.push(`no longer hidden: ${h.removed.join(", ")}`);
  // The on/off extras (Projections, salaries, Apps and the like)
  const flags = new Set([...Object.keys(a), ...Object.keys(b)].filter(k => typeof a[k] === "boolean" || typeof b[k] === "boolean"));
  flags.delete("allProductions");
  const words: Record<string, string> = {
    editProductions: "edit productions", financeViewOnly: "Finance view only", projections: "Projections", seeSalaries: "see salaries",
    appsManage: "manage apps", appsSupportSignIn: "support sign-in to apps", storageDelete: "delete storage items", materials: "Materials & kit",
  };
  for (const k of [...flags].sort()) if (!!a[k] !== !!b[k]) out.push(`${words[k] ?? k} ${b[k] ? "on" : "off"}`);
  // Events role (19 Dec 2026)
  if ((a.eventsRole ?? null) !== (b.eventsRole ?? null) && b.eventsRole) out.push(`events role ${String(b.eventsRole)}`);
  return out.join("; ");
}

/** "Chrome on Mac" from a browser's user agent; null when it can't tell. */
export function deviceFrom(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os ?? ua.slice(0, 60);
}
