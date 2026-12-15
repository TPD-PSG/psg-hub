// Assets stage 7 (15 Dec 2026): repairs (warranty checked first), disposals (a director approves; IT kit
// needs its data-wipe certificate; Finance closes the Sage fixed asset) and lost or stolen kit (the steps
// and the 72-hour breach decision). Any staff report; directors (admins) decide; Finance closes in Sage.
import { prisma } from "@/lib/prisma";
import { saveFile } from "@/lib/storage";
import { financeLevel } from "@/lib/permissions";
import {
  breachDue, CareInputError, DISPOSAL_METHODS, inWarranty, lossSteps, needsWipe, parseDisposal, parseLoss, parseRepair, parseRepairChange, repairOpen, REPAIR_STATUS,
} from "@/lib/assetCareCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";

const FILE = /^data:(application\/pdf|image\/(?:jpeg|png|webp|heic|heif));base64,([\s\S]+)$/;
const gbp = (n: number) => `£${n.toFixed(2)}`;

async function assetOf(id: number) {
  return prisma.asset.findUnique({ where: { id }, select: { id: true, number: true, name: true, type: true, status: true, warrantyEnd: true, supplierName: true } });
}

// ── Repairs ────────────────────────────────────────────────────────────
export async function addRepair(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const a = await assetOf(assetId);
  if (!a) return null;
  if (a.status === "disposed" || a.status === "moved") throw new CareInputError(a.status === "moved" ? "It's been moved to Kit and stock" : "It's been disposed of");
  const r = parseRepair(b);
  const warranty = inWarranty(a.warrantyEnd);
  const rep = await prisma.assetRepair.create({ data: { assetId, ...r, underWarranty: warranty, reportedById: v.userId, reportedByName: v.name, wasStatus: a.status === "repair" ? null : a.status } });
  if (a.status !== "lost") await prisma.asset.update({ where: { id: assetId }, data: { status: "repair" } });
  await logEvent(assetId, "repair", `Fault reported: ${r.fault}${warranty ? " (under warranty)" : ""}`, v);
  return rep;
}

export async function changeRepair(id: number, b: Record<string, unknown>, v: AssetViewer) {
  const rep = await prisma.assetRepair.findUnique({ where: { id }, include: { asset: { select: { id: true, status: true } } } });
  if (!rep) return null;
  const d = parseRepairChange(b);
  const closing = d.status && !repairOpen(d.status as string) && repairOpen(rep.status);
  await prisma.assetRepair.update({ where: { id }, data: { ...d, ...(closing ? { closedAt: new Date() } : {}) } });
  if (d.status === "fixed" && closing) {
    const others = await prisma.assetRepair.count({ where: { assetId: rep.assetId, id: { not: id }, status: { in: ["open", "with_fixer"] } } });
    if (!others && rep.asset.status === "repair") await prisma.asset.update({ where: { id: rep.assetId }, data: { status: rep.wasStatus && rep.wasStatus !== "repair" ? rep.wasStatus : "in_use" } });
  }
  if (d.status && d.status !== rep.status) await logEvent(rep.assetId, "repair", `Repair: ${REPAIR_STATUS[d.status as keyof typeof REPAIR_STATUS].toLowerCase()}${d.cost != null ? `, ${gbp(d.cost as number)}` : ""}${d.status === "cant_fix" ? ": dispose of it or replace it" : ""}`, v);
  return rep.assetId;
}

export async function repairsFor(assetId: number) {
  const list = await prisma.assetRepair.findMany({ where: { assetId }, orderBy: { id: "desc" } });
  return { list, total: Math.round(list.reduce((t, r) => t + (r.cost ?? 0), 0) * 100) / 100 };
}

// ── Disposals ──────────────────────────────────────────────────────────
export async function requestDisposal(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const a = await assetOf(assetId);
  if (!a) return null;
  if (a.status === "disposed") throw new CareInputError("It's already been disposed of");
  if (await prisma.assetDisposal.count({ where: { assetId, status: "pending" } })) throw new CareInputError("A disposal is already waiting for a director");
  if (await prisma.assetIssue.count({ where: { assetId, returnedAt: null } })) throw new CareInputError("Someone still has it: mark it back first");
  const d = parseDisposal(b);
  const row = await prisma.assetDisposal.create({ data: { assetId, ...d, requestedById: v.userId, requestedByName: v.name } });
  await logEvent(assetId, "disposal", `Asked to ${DISPOSAL_METHODS[d.method].toLowerCase()} it: ${d.reason}`, v);
  return row;
}

export async function addWipeCertificate(disposalId: number, f: unknown, v: AssetViewer) {
  const d = await prisma.assetDisposal.findUnique({ where: { id: disposalId }, select: { id: true, assetId: true, status: true } });
  if (!d) return null;
  if (d.status === "rejected") throw new CareInputError("That disposal was turned down");
  const file = f as { name?: unknown; dataUrl?: unknown } | null;
  const m = typeof file?.dataUrl === "string" ? FILE.exec(file.dataUrl) : null;
  if (!m) throw new CareInputError("The certificate must be a PDF or a photo");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > 15 * 1024 * 1024) throw new CareInputError("15 MB at most for a certificate");
  const name = (typeof file!.name === "string" && file!.name.trim() ? file!.name.trim() : "data-wipe certificate").slice(0, 120);
  const saved = await saveFile("asset-disposals", name, buf, m[1]);
  await prisma.assetDisposal.update({ where: { id: d.id }, data: { wipeName: name, wipeMime: m[1], wipeKey: saved.key, wipeData: saved.base64, wipeAt: new Date() } });
  await logEvent(d.assetId, "disposal", "Data-wipe certificate added", v);
  return d.assetId;
}

/** A director (admin) approves or turns it down. Approved: disposed, off the insurance list; Finance to close it in Sage. */
export async function decideDisposal(id: number, b: Record<string, unknown>, v: AssetViewer) {
  if (!v.isDirector) throw new CareInputError("Only a director can approve a disposal");
  const d = await prisma.assetDisposal.findUnique({ where: { id }, include: { asset: { select: { id: true, type: true, status: true } } } });
  if (!d) return null;
  if (d.status !== "pending") throw new CareInputError("It's already been decided");
  const approve = b.approve === true;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) || null : null;
  if (!approve && !note) throw new CareInputError("Say why not");
  if (approve && needsWipe(d.asset.type) && !d.wipeAt) throw new CareInputError("IT kit needs its data-wipe certificate before it goes");
  await prisma.assetDisposal.update({ where: { id }, data: { status: approve ? "approved" : "rejected", decidedAt: new Date(), decidedById: v.userId, decidedByName: v.name, decisionNote: note, wasStatus: d.asset.status } });
  if (approve) {
    await prisma.asset.update({ where: { id: d.assetId }, data: { status: "disposed" } });
    await prisma.assetSetAside.deleteMany({ where: { assetId: d.assetId } });
  }
  await logEvent(d.assetId, "disposal", approve ? `Disposed of (${DISPOSAL_METHODS[d.method as keyof typeof DISPOSAL_METHODS].toLowerCase()}), approved by ${v.name ?? "a director"}. Off the insurance list; Finance to close it in Sage.` : `Disposal turned down: ${note}`, v);
  return d.assetId;
}

async function isFinance(v: AssetViewer) {
  if (v.role === "admin") return true;
  const u = await prisma.user.findUnique({ where: { id: v.userId ?? 0 }, select: { role: true, permissions: true } });
  return financeLevel(u?.role, u?.permissions) === "full";
}

export async function sageClosed(id: number, v: AssetViewer) {
  if (!(await isFinance(v))) throw new CareInputError("Finance marks it closed in Sage");
  const d = await prisma.assetDisposal.findUnique({ where: { id } });
  if (!d) return null;
  if (d.status !== "approved") throw new CareInputError("It hasn't been approved");
  if (d.sageClosedAt) throw new CareInputError("Already closed in Sage");
  await prisma.assetDisposal.update({ where: { id }, data: { sageClosedAt: new Date(), sageClosedBy: v.name } });
  await logEvent(d.assetId, "disposal", "Fixed asset closed in Sage", v);
  return d.assetId;
}

export function disposalsFor(assetId: number) {
  return prisma.assetDisposal.findMany({ where: { assetId }, orderBy: { id: "desc" }, select: { id: true, method: true, reason: true, saleValue: true, recycler: true, status: true, requestedAt: true, requestedByName: true, decidedAt: true, decidedByName: true, decisionNote: true, wipeName: true, wipeAt: true, sageClosedAt: true, sageClosedBy: true } });
}

// ── Lost or stolen ─────────────────────────────────────────────────────
export async function reportLoss(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const a = await assetOf(assetId);
  if (!a) return null;
  if (a.status === "disposed" || a.status === "lost") throw new CareInputError(a.status === "lost" ? "It's already reported lost or stolen" : "It's been disposed of");
  const l = parseLoss(b);
  const row = await prisma.assetLoss.create({ data: { assetId, ...l, reportedById: v.userId, reportedByName: v.name, wasStatus: a.status } });
  await prisma.asset.update({ where: { id: assetId }, data: { status: "lost" } });
  await prisma.assetIssue.updateMany({ where: { assetId, returnedAt: null }, data: { returnedAt: new Date(), returnedById: v.userId, returnedByName: v.name, returnNotes: `Reported ${l.kind}` } });
  await prisma.assetSetAside.deleteMany({ where: { assetId } });
  await logEvent(assetId, "lost", `Reported ${l.kind}: ${l.details}${l.personalData ? ". Personal data could have been on it: breach decision due within 72 hours" : ""}`, v);
  return row;
}

/** Tick a step, record the breach decision (directors), the police or insurance reference, or found again. */
export async function updateLoss(id: number, b: Record<string, unknown>, v: AssetViewer) {
  const l = await prisma.assetLoss.findUnique({ where: { id } });
  if (!l) return null;
  if (l.closedAt) throw new CareInputError("That report is closed");
  const data: Record<string, unknown> = {};
  const said: string[] = [];
  if (b.locked === true && !l.lockedAt) { data.lockedAt = new Date(); said.push("locked and wiped"); }
  if (b.accessCut === true && !l.accessCutAt) { data.accessCutAt = new Date(); said.push("Microsoft 365 and Hub access cut"); }
  if (b.breach !== undefined) {
    if (!v.isDirector) throw new CareInputError("A director makes the breach decision");
    if (b.breach !== "reportable" && b.breach !== "not_reportable") throw new CareInputError("Reportable or not?");
    const note = typeof b.breachNote === "string" ? b.breachNote.trim().slice(0, 1000) : "";
    if (!note) throw new CareInputError("Note why (what data, and who could see it)");
    Object.assign(data, { breach: b.breach, breachAt: new Date(), breachByName: v.name, breachNote: note });
    said.push(b.breach === "reportable" ? "breach decision: reportable to the ICO" : "breach decision: not reportable");
  }
  for (const k of ["policeRef", "insuranceRef"] as const) {
    if (typeof b[k] === "string") { const t = (b[k] as string).trim().slice(0, 80); if (t) { data[k] = t; said.push(k === "policeRef" ? `police reference ${t}` : `insurance: ${t}`); } }
  }
  if (b.found === true) {
    Object.assign(data, { foundAt: new Date(), closedAt: new Date() });
    await prisma.asset.update({ where: { id: l.assetId }, data: { status: l.wasStatus && l.wasStatus !== "lost" ? (l.wasStatus === "in_use" ? "spare" : l.wasStatus) : "spare" } });
    said.push("found again");
  }
  if (b.close === true && !data.closedAt) {
    const a = await assetOf(l.assetId);
    const left = lossSteps({ ...l, ...data } as typeof l, needsWipe(a?.type ?? "")).filter(s => !s.done);
    if (left.length) throw new CareInputError(`Still to do: ${left.map(s => s.label.toLowerCase()).join(", ")}`);
    data.closedAt = new Date(); said.push("report closed");
  }
  if (!Object.keys(data).length) throw new CareInputError("Nothing to save");
  await prisma.assetLoss.update({ where: { id }, data });
  await logEvent(l.assetId, "lost", `${l.kind === "stolen" ? "Stolen" : "Lost"}: ${said.join(", ")}`, v);
  return l.assetId;
}

export async function lossesFor(assetId: number) {
  const a = await assetOf(assetId);
  const list = await prisma.assetLoss.findMany({ where: { assetId }, orderBy: { id: "desc" } });
  return list.map(l => ({ ...l, breachDue: l.personalData && !l.breach ? breachDue(l.reportedAt) : null, steps: lossSteps(l, needsWipe(a?.type ?? "")) }));
}

/** Waiting on you: disposals and breach decisions for directors; open lost or stolen reports for directors
 *  and whoever reported them; disposals to close in Sage for Finance. */
export async function careWaitingFor(userId: number, role: string) {
  const items: { text: string; detail: string; href: string; at: string }[] = [];
  const admin = role === "admin";
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, permissions: true } });
  const finance = admin || financeLevel(u?.role, u?.permissions) === "full";
  if (admin) {
    const pending = await prisma.assetDisposal.findMany({ where: { status: "pending" }, select: { requestedAt: true, method: true, reason: true, wipeAt: true, asset: { select: { number: true, name: true, type: true } } } });
    for (const d of pending) items.push({ text: `Approve: ${DISPOSAL_METHODS[d.method as keyof typeof DISPOSAL_METHODS].toLowerCase()} ${d.asset.number} ${d.asset.name}`, detail: `${d.reason}${needsWipe(d.asset.type) && !d.wipeAt ? " · waiting for its data-wipe certificate" : ""}`, href: `/assets/${d.asset.number}`, at: d.requestedAt.toISOString() });
  }
  const losses = await prisma.assetLoss.findMany({ where: { closedAt: null, ...(admin ? {} : { reportedById: userId }) }, select: { kind: true, reportedAt: true, personalData: true, breach: true, lockedAt: true, accessCutAt: true, policeRef: true, insuranceRef: true, asset: { select: { number: true, name: true, type: true } } } });
  for (const l of losses) {
    const left = lossSteps(l, needsWipe(l.asset.type)).filter(s => !s.done && (admin || s.key !== "breach"));
    if (!left.length) continue;
    const due = l.personalData && !l.breach ? breachDue(l.reportedAt) : null;
    items.push({ text: `${l.kind === "stolen" ? "Stolen" : "Lost"}: ${l.asset.number} ${l.asset.name}`, detail: `${due && admin ? `Breach decision by ${due.toISOString().slice(0, 16).replace("T", " ")} · ` : ""}Still to do: ${left.map(s => s.label.toLowerCase()).join(", ")}`, href: `/assets/${l.asset.number}`, at: l.reportedAt.toISOString() });
  }
  if (finance) {
    const toClose = await prisma.assetDisposal.findMany({ where: { status: "approved", sageClosedAt: null }, select: { decidedAt: true, asset: { select: { number: true, name: true, sageRef: true } } } });
    for (const d of toClose) items.push({ text: `Close ${d.asset.number} ${d.asset.name} in Sage`, detail: d.asset.sageRef ? `Sage fixed asset ${d.asset.sageRef}` : "Disposed of: close its fixed asset in Sage", href: `/assets/${d.asset.number}`, at: (d.decidedAt ?? new Date()).toISOString() });
  }
  return items;
}

/** The insurance list: everything still held (not disposed of, not lost or stolen). Stage 9 adds the download. */
export function insuranceList(entityId?: number | null) {
  return prisma.asset.findMany({
    where: { status: { notIn: ["disposed", "lost", "moved"] }, ...(entityId ? { entityId } : {}) },
    orderBy: [{ entityId: "asc" }, { number: "asc" }],
    select: { id: true, number: true, name: true, type: true, entityId: true, make: true, model: true, serial: true, replacementValue: true, cost: true, location: true, status: true, entity: { select: { name: true, shortName: true } } },
  });
}
