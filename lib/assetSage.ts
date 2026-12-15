// Assets stage 10 (15 Dec 2026): the Sage link, through the Hub's Sage 50 files (there's no live Sage
// connection yet). A supplier bill line coded to a fixed-asset nominal makes a draft asset; the keepers
// confirm it (type, serial, where) and it's on the register; Finance then puts the asset number on the
// Sage fixed asset (its Sage ref here). Book values are read back from Sage's Fixed Asset Register report;
// subscription costs come from each tool's Sage supplier's bills.
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";
import { icSettings } from "@/lib/intercompany";
import { isAssetType } from "@/lib/assetsCore";
import { keepersFor } from "@/lib/assetChecksCore";
import { keepers } from "@/lib/assetChecks";
import { createAsset, logEvent, type AssetViewer } from "@/lib/assetsServer";
import { canRunCount } from "@/lib/assetCount";
import { ASSET_NOMINALS, guessType, isAssetNominal, lineNominal, parseBookValues, SageAssetError } from "@/lib/assetSageCore";

const FROM = "assets.sageFrom";

/** When drafts start from: set the first time this runs to 60 days back, so old bills don't flood in. */
async function since() {
  const s = await prisma.setting.findUnique({ where: { key: FROM } });
  if (s) return new Date(s.value);
  const d = new Date(Date.now() - 60 * 864e5);
  await prisma.setting.create({ data: { key: FROM, value: d.toISOString() } }).catch(() => {});
  return d;
}

/** Make drafts from new supplier bills coded to fixed assets. Safe to run again: one draft per line. */
export async function syncDrafts() {
  const [start, ic] = await Promise.all([since(), icSettings().catch(() => null)]);
  // Only bills typed in over the last 60 days (and not before Assets went live) are looked at each time
  const from = new Date(Math.max(start.getTime(), Date.now() - 60 * 864e5));
  const bills = await prisma.companyInvoice.findMany({
    where: { type: "purchase", kind: "invoice", voidedAt: null, status: { not: "void" }, createdAt: { gte: from } },
    select: { id: true, reference: true, description: true, party: true, netAmount: true, issueDate: true, createdAt: true, entityId: true, nominalCode: true, supplierId: true, supplier: { select: { name: true, defaultNominal: true, twsDefaultNominal: true } }, lines: { select: { id: true, description: true, quantity: true, unitPrice: true, nominalCode: true } } },
  });
  if (!bills.length) return 0;
  const have = new Set((await prisma.assetDraft.findMany({ where: { invoiceId: { in: bills.map(b => b.id) } }, select: { invoiceId: true, lineId: true } })).map(d => `${d.invoiceId}:${d.lineId}`));
  let made = 0;
  for (const b of bills) {
    const entityId = b.entityId ?? ic?.psgEntityId;
    if (!entityId) continue;
    const supNom = entityId === ic?.twsEntityId ? b.supplier?.twsDefaultNominal : b.supplier?.defaultNominal;
    const parts = b.lines.length
      ? b.lines.map(l => ({ lineId: l.id, text: l.description, qty: l.quantity, each: l.unitPrice, code: lineNominal(l.nominalCode, b.nominalCode, supNom) }))
      : [{ lineId: 0, text: b.description || b.party, qty: 1, each: b.netAmount, code: lineNominal(null, b.nominalCode, supNom) }];
    for (const p of parts) {
      if (!isAssetNominal(p.code) || have.has(`${b.id}:${p.lineId}`)) continue;
      const quantity = Math.max(1, Math.min(50, Math.round(p.qty || 1)));
      await prisma.assetDraft.create({ data: { invoiceId: b.id, lineId: p.lineId, entityId, supplierId: b.supplierId, supplierName: b.supplier?.name ?? b.party, invoiceRef: b.reference, description: (p.text || b.description || "Asset purchase").slice(0, 300), quantity, cost: Math.round(p.each * 100) / 100, boughtAt: b.issueDate ?? b.createdAt, nominalCode: p.code } }).then(() => made++).catch(() => {});
    }
  }
  return made;
}

export async function draftsList(status: "pending" | "all" = "pending") {
  await syncDrafts();
  const list = await prisma.assetDraft.findMany({ where: status === "pending" ? { status: "pending" } : {}, orderBy: { id: "desc" }, take: 200 });
  return list.map(d => ({ ...d, typeGuess: guessType(d.nominalCode, d.description), nominalName: d.nominalCode ? ASSET_NOMINALS[d.nominalCode] ?? null : null, assetIds: d.assetIds ? (JSON.parse(d.assetIds) as number[]) : [] }));
}

/** The keepers (or an admin) confirm a draft: { type, name, serials: [..], location }. One asset each. */
export async function makeFromDraft(id: number, b: Record<string, unknown>, v: AssetViewer) {
  if (!(await canRunCount(v))) throw new SageAssetError("Admins and the asset keepers add bought kit to the register");
  const d = await prisma.assetDraft.findUnique({ where: { id } });
  if (!d) return null;
  if (d.status !== "pending") throw new SageAssetError("It's already been dealt with");
  if (!isAssetType(b.type)) throw new SageAssetError("Pick its type");
  const name = typeof b.name === "string" && b.name.trim() ? b.name.trim().slice(0, 160) : d.description.slice(0, 160);
  const serials = Array.isArray(b.serials) ? b.serials.map(s => String(s ?? "").trim().slice(0, 80)) : [];
  const ids: number[] = [];
  for (let i = 0; i < d.quantity; i++) {
    const a = await createAsset({ entityId: d.entityId, type: b.type, name, serial: serials[i] || null, supplierId: d.supplierId, supplierName: d.supplierId ? null : d.supplierName, boughtAt: d.boughtAt?.toISOString().slice(0, 10) ?? null, cost: d.cost, location: typeof b.location === "string" ? b.location : null, status: "spare" }, v, { event: `From the supplier bill${d.invoiceRef ? ` ${d.invoiceRef}` : ""} (${d.supplierName ?? "supplier"}), Sage nominal ${d.nominalCode}` });
    ids.push(a.id);
  }
  await prisma.assetDraft.update({ where: { id }, data: { status: "made", assetIds: JSON.stringify(ids), decidedAt: new Date(), decidedByName: v.name } });
  return ids;
}

export async function dismissDraft(id: number, note: unknown, v: AssetViewer) {
  if (!(await canRunCount(v))) throw new SageAssetError("Admins and the asset keepers deal with bought kit");
  const d = await prisma.assetDraft.findUnique({ where: { id } });
  if (!d) return null;
  if (d.status !== "pending") throw new SageAssetError("It's already been dealt with");
  const why = typeof note === "string" ? note.trim().slice(0, 500) : "";
  if (!why) throw new SageAssetError("Say why it isn't an asset (e.g. a repair, or already on the register)");
  await prisma.assetDraft.update({ where: { id }, data: { status: "dismissed", note: why, decidedAt: new Date(), decidedByName: v.name } });
  return d.id;
}

async function isFinance(userId: number | null, role: string) {
  if (role === "admin") return true;
  const u = await prisma.user.findUnique({ where: { id: userId ?? 0 }, select: { role: true, permissions: true } });
  return financeLevel(u?.role, u?.permissions) === "full";
}
export const canSageFinance = (v: { userId: number | null; role: string }) => isFinance(v.userId, v.role);

/** Assets made from bills that don't have their Sage fixed-asset ref yet: Finance's to-do. */
export async function needSageRef() {
  const made = await prisma.assetDraft.findMany({ where: { status: "made" }, select: { assetIds: true } });
  const ids = made.flatMap(d => (d.assetIds ? (JSON.parse(d.assetIds) as number[]) : []));
  if (!ids.length) return [];
  return prisma.asset.findMany({ where: { id: { in: ids }, sageRef: null, status: { notIn: ["disposed", "moved"] } }, orderBy: { number: "asc" }, select: { id: true, number: true, name: true, cost: true, boughtAt: true, entityId: true } });
}

/** Sage's Fixed Asset Register: match each row to an asset by its Sage ref (or its asset number) and keep the book value. */
export async function importBookValues(rows: unknown[][], v: AssetViewer) {
  if (!(await isFinance(v.userId, v.role))) throw new SageAssetError("Finance reads in the book values");
  const lines = parseBookValues(rows);
  if (!lines.length) throw new SageAssetError("No assets with a book value in that file");
  const assets = await prisma.asset.findMany({ select: { id: true, number: true, sageRef: true } });
  const byRef = new Map<string, number>();
  for (const a of assets) { byRef.set(a.number.toUpperCase(), a.id); if (a.sageRef) byRef.set(a.sageRef.toUpperCase(), a.id); }
  const now = new Date();
  let matched = 0;
  const unmatched: string[] = [];
  for (const l of lines) {
    const id = byRef.get(l.ref);
    if (!id) { unmatched.push(l.description ? `${l.ref} (${l.description})` : l.ref); continue; }
    await prisma.asset.update({ where: { id }, data: { bookValue: l.bookValue, bookValueAt: now } });
    await logEvent(id, "sage", "Book value read in from Sage", v);
    matched++;
  }
  return { rows: lines.length, matched, unmatched: unmatched.slice(0, 50) };
}

/** Subscription costs read back: each supplier's bills in the last 12 months, and the latest. */
export async function supplierSpend(supplierIds: number[]) {
  if (!supplierIds.length) return new Map<number, { year: number; last: { amount: number; at: Date } | null }>();
  const from = new Date(Date.now() - 365 * 864e5);
  const bills = await prisma.companyInvoice.findMany({ where: { type: "purchase", supplierId: { in: supplierIds }, voidedAt: null, status: { not: "void" }, OR: [{ issueDate: { gte: from } }, { issueDate: null, createdAt: { gte: from } }] }, select: { supplierId: true, netAmount: true, issueDate: true, createdAt: true, kind: true } });
  const out = new Map<number, { year: number; last: { amount: number; at: Date } | null }>();
  for (const b of bills) {
    const s = out.get(b.supplierId!) ?? { year: 0, last: null };
    const amt = b.kind === "credit" ? -b.netAmount : b.netAmount;
    const at = b.issueDate ?? b.createdAt;
    s.year = Math.round((s.year + amt) * 100) / 100;
    if (b.kind !== "credit" && (!s.last || at > s.last.at)) s.last = { amount: b.netAmount, at };
    out.set(b.supplierId!, s);
  }
  return out;
}

/** Waiting on you: drafts to confirm (that company's keepers, admins when none); Sage refs to add (Finance). */
export async function sageWaitingFor(userId: number, role: string) {
  if (role !== "admin" && role !== "member") return [];
  const items: { text: string; detail: string; href: string; at: string }[] = [];
  await syncDrafts().catch(() => 0);
  const [drafts, k, admins] = await Promise.all([prisma.assetDraft.findMany({ where: { status: "pending" } }), keepers(), prisma.user.findMany({ where: { role: "admin", deactivatedAt: null }, select: { id: true } })]);
  const adminIds = admins.map(a => a.id);
  for (const d of drafts) {
    if (!keepersFor(d.entityId, k, adminIds).includes(userId)) continue;
    items.push({ text: `New asset bought: ${d.quantity > 1 ? `${d.quantity} × ` : ""}${d.description}`, detail: `${d.supplierName ?? "Supplier"}${d.invoiceRef ? ` bill ${d.invoiceRef}` : ""}${d.cost != null ? ` · £${d.cost.toFixed(2)} each` : ""}. Add it to the register.`, href: "/assets/sage", at: d.createdAt.toISOString() });
  }
  if (await isFinance(userId, role)) {
    for (const a of await needSageRef()) items.push({ text: `Put ${a.number} on its Sage fixed asset`, detail: `${a.name}: add the fixed asset in Sage with ${a.number} as its reference, then type its Sage ref on the asset`, href: `/assets/${encodeURIComponent(a.number)}`, at: (a.boughtAt ?? new Date()).toISOString() });
  }
  return items;
}
