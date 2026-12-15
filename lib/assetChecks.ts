// Assets stage 2 (15 Dec 2026): asset checks in the database: each type's checks, an asset's own
// checks, logging a result with its certificate, the checks due list, and who's told when one's overdue.
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { checkName, checkState, CheckInputError, DEFAULT_TYPE_CHECKS, keepersFor, needsAction, parseCheck, parseKeepers, parseRecord, STATUS_ORDER, type CheckStatus } from "@/lib/assetChecksCore";
import { ASSET_TYPES, onRegister } from "@/lib/assetsCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";

const SEEDED = "assets.typeChecksSeeded";
export const KEEPERS = "assets.keepers";

/** Each type's checks; the first time, the usual ones are put in. */
export async function typeChecks() {
  if (!(await prisma.setting.findUnique({ where: { key: SEEDED } }))) {
    for (const [type, list] of Object.entries(DEFAULT_TYPE_CHECKS)) for (const c of list) {
      await prisma.assetTypeCheck.upsert({ where: { type_kind_label: { type, kind: c.kind, label: c.label ?? "" } }, update: {}, create: { type, kind: c.kind, label: c.label ?? "", intervalMonths: c.intervalMonths } });
    }
    await prisma.setting.upsert({ where: { key: SEEDED }, update: {}, create: { key: SEEDED, value: new Date().toISOString() } });
  }
  return prisma.assetTypeCheck.findMany({ orderBy: [{ type: "asc" }, { kind: "asc" }, { label: "asc" }] });
}

/** Save one type's whole list of checks. Assets of that type already on the register get any new ones. */
export async function saveTypeChecks(type: string, raw: unknown, v: AssetViewer) {
  if (!(type in ASSET_TYPES)) throw new CheckInputError("Unknown type");
  if (!Array.isArray(raw) || raw.length > 12) throw new CheckInputError("Up to 12 checks for a type");
  const list = raw.map(r => parseCheck((r ?? {}) as Record<string, unknown>));
  const keys = new Set<string>();
  for (const c of list) { const k = `${c.kind}|${c.label}`; if (keys.has(k)) throw new CheckInputError(`${checkName(c)} is in the list twice`); keys.add(k); }
  await typeChecks();
  await prisma.$transaction([
    prisma.assetTypeCheck.deleteMany({ where: { type } }),
    ...list.map(c => prisma.assetTypeCheck.create({ data: { type, ...c } })),
  ]);
  const assets = await prisma.asset.findMany({ where: { type, status: { notIn: ["disposed", "moved"] } }, select: { id: true } });
  for (const a of assets) await addTypeChecks(a.id, type, v);
  return typeChecks();
}

/** Give an asset its type's checks that it doesn't have yet (on adding it, or changing its type). */
export async function addTypeChecks(assetId: number, type: string, v: { userId: number | null; name: string | null }) {
  const [wanted, have] = await Promise.all([
    typeChecks().then(all => all.filter(c => c.type === type)),
    prisma.assetCheck.findMany({ where: { assetId, archived: false }, select: { kind: true, label: true } }),
  ]);
  const missing = wanted.filter(w => !have.some(h => h.kind === w.kind && h.label === w.label));
  for (const c of missing) await prisma.assetCheck.create({ data: { assetId, kind: c.kind, label: c.label, intervalMonths: c.intervalMonths } });
  if (missing.length) await logEvent(assetId, "check", `Checks added for its type: ${missing.map(checkName).join(", ")}`, v);
}

const REC_SELECT = { id: true, doneAt: true, passed: true, doneBy: true, notes: true, nextDue: true, certName: true, createdAt: true } as const;
const CHECK_SELECT = {
  id: true, assetId: true, kind: true, label: true, intervalMonths: true, firstDue: true,
  records: { orderBy: [{ doneAt: "desc" }, { id: "desc" }] as ({ doneAt: "desc" } | { id: "desc" })[], take: 20, select: REC_SELECT },
};

type CheckRow = { id: number; kind: string; label: string; intervalMonths: number; firstDue: Date | null; records: { id: number; doneAt: Date; passed: boolean; doneBy: string | null; notes: string | null; nextDue: Date | null; certName: string | null }[] };
export function withState<T extends CheckRow>(c: T, now = new Date()) {
  const st = checkState(c, c.records, now);
  return { ...c, name: checkName(c), status: st.status as CheckStatus, due: st.due ? st.due.toISOString() : null };
}

/** An asset's checks, worst first. */
export async function assetChecks(assetId: number, now = new Date()) {
  const rows = await prisma.assetCheck.findMany({ where: { assetId, archived: false }, select: CHECK_SELECT, orderBy: { id: "asc" } });
  return rows.map(c => withState(c, now)).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
}

export async function addCheck(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const c = parseCheck(b);
  if (await prisma.assetCheck.findFirst({ where: { assetId, archived: false, kind: c.kind, label: c.label } })) throw new CheckInputError(`It already has ${checkName(c)}`);
  const firstDue = typeof b.firstDue === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.firstDue) ? new Date(`${b.firstDue}T00:00:00Z`) : null;
  await prisma.assetCheck.create({ data: { assetId, ...c, firstDue } });
  await logEvent(assetId, "check", `Check added: ${checkName(c)}, every ${c.intervalMonths} month${c.intervalMonths === 1 ? "" : "s"}`, v);
}

export async function changeCheck(id: number, b: Record<string, unknown>, v: AssetViewer) {
  const c = await prisma.assetCheck.findUnique({ where: { id } });
  if (!c) return null;
  if (b.archived === true) {
    await prisma.assetCheck.update({ where: { id }, data: { archived: true } });
    await logEvent(c.assetId, "check", `Check taken off: ${checkName(c)}`, v);
    return c.assetId;
  }
  const n = Number(b.intervalMonths);
  if (!Number.isInteger(n) || n < 1 || n > 120) throw new CheckInputError("How often: 1 to 120 months");
  await prisma.assetCheck.update({ where: { id }, data: { intervalMonths: n } });
  await logEvent(c.assetId, "check", `${checkName(c)} now every ${n} month${n === 1 ? "" : "s"}`, v);
  return c.assetId;
}

const CERT = /^data:(application\/pdf|image\/(?:jpeg|png|webp|heic|heif));base64,([\s\S]+)$/;
/** Log a result, with its certificate if there is one. A pass sets the next due date. */
export async function recordCheck(checkId: number, b: Record<string, unknown>, v: AssetViewer, now = new Date()) {
  const c = await prisma.assetCheck.findUnique({ where: { id: checkId }, include: { asset: { select: { id: true } } } });
  if (!c || c.archived) return null;
  const r = parseRecord(b, c.intervalMonths, now);
  let cert: { certName: string; certMime: string; certKey: string | null; certData: string | null } | null = null;
  const f = b.certificate as { name?: unknown; dataUrl?: unknown } | null | undefined;
  if (f && typeof f.dataUrl === "string") {
    const m = CERT.exec(f.dataUrl);
    if (!m) throw new CheckInputError("The certificate must be a PDF or a photo");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > 15 * 1024 * 1024) throw new CheckInputError("15 MB at most for a certificate");
    const name = (typeof f.name === "string" && f.name.trim() ? f.name.trim() : "certificate").slice(0, 120);
    const saved = await saveFile("asset-checks", name, buf, m[1]);
    cert = { certName: name, certMime: m[1], certKey: saved.key, certData: saved.base64 };
  }
  await prisma.assetCheckRecord.create({ data: { checkId, ...r, ...(cert ?? {}), byUserId: v.userId } });
  await logEvent(c.assetId, "check", `${checkName(c)} ${r.passed ? "passed" : `failed: ${r.notes}`}${r.doneBy ? ` (${r.doneBy})` : ""}${cert ? ", certificate added" : ""}`, v);
  return c.assetId;
}

export type DueLine = {
  checkId: number; assetId: number; number: string; asset: string; entityId: number; company: string; location: string | null; type: string;
  name: string; often: number; status: CheckStatus; due: string | null; last: string | null; lastPassed: boolean | null; lastBy: string | null; hasCert: boolean;
};

/** Every check on assets still on the register, worst first. */
export async function dueList(opts: { entityIds?: number[] | null; now?: Date } = {}): Promise<DueLine[]> {
  const now = opts.now ?? new Date();
  const rows = await prisma.assetCheck.findMany({
    where: { archived: false, asset: { status: { notIn: ["disposed", "lost", "moved"] }, ...(opts.entityIds ? { entityId: { in: opts.entityIds } } : {}) } },
    select: { ...CHECK_SELECT, records: { ...CHECK_SELECT.records, take: 1 }, asset: { select: { id: true, number: true, name: true, entityId: true, location: true, type: true, status: true, entity: { select: { name: true, shortName: true } } } } },
  });
  return rows.filter(c => onRegister(c.asset.status)).map(c => {
    const s = withState(c, now);
    const last = c.records[0] ?? null;
    return {
      checkId: c.id, assetId: c.asset.id, number: c.asset.number, asset: c.asset.name, entityId: c.asset.entityId, company: c.asset.entity.shortName ?? c.asset.entity.name,
      location: c.asset.location, type: c.asset.type, name: s.name, often: c.intervalMonths, status: s.status, due: s.due, last: last ? last.doneAt.toISOString() : null,
      lastPassed: last ? last.passed : null, lastBy: last?.doneBy ?? null, hasCert: !!last?.certName,
    };
  }).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (a.due ?? "9").localeCompare(b.due ?? "9") || a.number.localeCompare(b.number));
}

export async function keepers() {
  return parseKeepers((await prisma.setting.findUnique({ where: { key: KEEPERS } }))?.value);
}
export async function saveKeepers(raw: unknown) {
  const k = parseKeepers(JSON.stringify(raw ?? {}));
  const ids = [...new Set(Object.values(k).flat())];
  if (ids.length) {
    const ok = await prisma.user.count({ where: { id: { in: ids }, role: { in: ["admin", "member"] }, deactivatedAt: null } });
    if (ok !== ids.length) throw new CheckInputError("Keepers must be staff");
  }
  await prisma.setting.upsert({ where: { key: KEEPERS }, update: { value: JSON.stringify(k) }, create: { key: KEEPERS, value: JSON.stringify(k) } });
  return k;
}

/** Overdue and failed checks this person should act on: the ones for companies they keep (admins when no keeper is named). */
export async function checksWaitingFor(userId: number, role: string, now = new Date()): Promise<DueLine[]> {
  if (role !== "admin" && role !== "member") return [];
  const [k, admins] = await Promise.all([keepers(), prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })]);
  const adminIds = admins.map(a => a.id);
  const lines = (await dueList({ now })).filter(l => needsAction(l.status));
  return lines.filter(l => keepersFor(l.entityId, k, adminIds).includes(userId));
}

/** A route's answer to bad input. */
export function checkError(e: unknown) {
  if (e instanceof CheckInputError) return Response.json({ error: e.message }, { status: 400 });
  throw e;
}
