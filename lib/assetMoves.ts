// Assets stage 8 (15 Dec 2026): move an item between Assets and Kit and stock, either way, keeping its
// QR label (the asset number becomes the kit barcode, or the other way) and its history. Any staff ask;
// a director approves; Finance is told when it has a Sage fixed asset (or a purchase cost) to move.
import { prisma } from "@/lib/prisma";
import { financeLevel } from "@/lib/permissions";
import { onRegister, type AssetType, isAssetType } from "@/lib/assetsCore";
import { logEvent, type AssetViewer } from "@/lib/assetsServer";
import { OutInputError, parseMove } from "@/lib/assetOutsCore";

/** Ask to move an asset into Kit and stock as a unit of `productId`. */
export async function askToKit(assetId: number, b: Record<string, unknown>, v: AssetViewer) {
  const a = await prisma.asset.findUnique({ where: { id: assetId }, select: { id: true, number: true, name: true, status: true, entityId: true, sageRef: true, cost: true, issues: { where: { returnedAt: null }, select: { id: true } }, outs: { where: { backAt: null }, select: { id: true } } } });
  if (!a) return null;
  const reason = parseMove(b);
  if (!onRegister(a.status) || a.status === "lost") throw new OutInputError("Disposed, moved, lost or stolen kit can't be moved");
  if (a.issues.length || a.outs.length) throw new OutInputError("Someone has it or it's out on a show: get it back first");
  const productId = Number(b.productId);
  const p = Number.isInteger(productId) ? await prisma.rentalProduct.findUnique({ where: { id: productId }, select: { id: true, name: true, entityId: true, archived: true } }) : null;
  if (!p || p.archived) throw new OutInputError("Pick the kit item it becomes a unit of");
  if (p.entityId !== a.entityId) throw new OutInputError("That kit item belongs to the other company");
  if (await prisma.assetTransfer.count({ where: { assetId, status: "pending" } })) throw new OutInputError("A move is already waiting for a director");
  const clash = await prisma.rentalUnit.findUnique({ where: { barcode: a.number }, select: { status: true } });
  if (clash && clash.status !== "retired") throw new OutInputError(`${a.number} is already a kit barcode`);
  const t = await prisma.assetTransfer.create({ data: { direction: "to_kit", assetId, productId: p.id, label: `${a.number} ${a.name} → ${p.name}`, reason, requestedById: v.userId, requestedByName: v.name, financeNeeded: !!a.sageRef || a.cost != null } });
  await logEvent(assetId, "moved", `Asked to move it to Kit and stock as a ${p.name}: ${reason}`, v);
  return t;
}

/** Ask to move a kit unit (by barcode) into Assets. */
export async function askToAsset(b: Record<string, unknown>, v: AssetViewer) {
  const reason = parseMove(b);
  const barcode = typeof b.barcode === "string" ? b.barcode.trim().replace(/^#/, "") : "";
  const u = barcode ? await prisma.rentalUnit.findUnique({ where: { barcode }, select: { id: true, barcode: true, status: true, purchaseCost: true, product: { select: { name: true, entityId: true } }, hireUnits: { where: { backAt: null }, select: { id: true } } } }) : null;
  if (!u) throw new OutInputError("No kit unit with that barcode");
  if (u.status !== "available" || u.hireUnits.length) throw new OutInputError("It's out on a hire, in repair or retired: it has to be in stock");
  if (!isAssetType(b.type)) throw new OutInputError("Pick its asset type");
  const clash = await prisma.asset.findUnique({ where: { number: u.barcode }, select: { status: true } });
  if (clash && clash.status !== "moved") throw new OutInputError(`${u.barcode} is already an asset number`);
  if (await prisma.assetTransfer.count({ where: { unitId: u.id, status: "pending" } })) throw new OutInputError("A move is already waiting for a director");
  return prisma.assetTransfer.create({ data: { direction: "to_asset", unitId: u.id, entityId: u.product.entityId, type: b.type as AssetType, label: `${u.barcode} ${u.product.name} → Assets`, reason, requestedById: v.userId, requestedByName: v.name, financeNeeded: u.purchaseCost != null } });
}

/** A director approves (and it moves) or turns it down. */
export async function decideMove(id: number, b: Record<string, unknown>, v: AssetViewer) {
  if (!v.isDirector) throw new OutInputError("Only a director can approve a move");
  const t = await prisma.assetTransfer.findUnique({ where: { id } });
  if (!t) return null;
  if (t.status !== "pending") throw new OutInputError("It's already been decided");
  const approve = b.approve === true;
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) || null : null;
  if (!approve && !note) throw new OutInputError("Say why not");
  const stamp = { decidedAt: new Date(), decidedById: v.userId, decidedByName: v.name, decisionNote: note };
  if (!approve) {
    await prisma.assetTransfer.update({ where: { id }, data: { status: "rejected", ...stamp } });
    if (t.assetId) await logEvent(t.assetId, "moved", `Move to Kit and stock turned down: ${note}`, v);
    return t;
  }
  const when = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" });
  if (t.direction === "to_kit") {
    const a = await prisma.asset.findUnique({ where: { id: t.assetId! }, select: { id: true, number: true, name: true, serial: true, boughtAt: true, cost: true, location: true, status: true, issues: { where: { returnedAt: null }, select: { id: true } }, outs: { where: { backAt: null }, select: { id: true } } } });
    if (!a || !onRegister(a.status) || a.status === "lost" || a.issues.length || a.outs.length) throw new OutInputError("It can't be moved now: check who has it and its status");
    const note = `Moved from Assets (${a.number} ${a.name}) on ${when}`;
    const old = await prisma.rentalUnit.findUnique({ where: { barcode: a.number }, select: { id: true, notes: true } });
    const unit = old
      ? await prisma.rentalUnit.update({ where: { id: old.id }, data: { productId: t.productId!, status: "available", notes: [old.notes, note].filter(Boolean).join("\n") } })
      : await prisma.rentalUnit.create({ data: { productId: t.productId!, barcode: a.number, serial: a.serial, purchasedAt: a.boughtAt, purchaseCost: a.cost, location: a.location, notes: note } });
    await prisma.asset.update({ where: { id: a.id }, data: { status: "moved" } });
    await prisma.assetSetAside.deleteMany({ where: { assetId: a.id } });
    await prisma.assetTransfer.update({ where: { id }, data: { status: "approved", unitId: unit.id, ...stamp } });
    await logEvent(a.id, "moved", `Moved to Kit and stock, approved by ${v.name ?? "a director"}. Same label: ${a.number}.${t.financeNeeded ? " Finance told." : ""}`, v);
    return t;
  }
  const u = await prisma.rentalUnit.findUnique({ where: { id: t.unitId! }, select: { id: true, barcode: true, serial: true, purchasedAt: true, purchaseCost: true, location: true, status: true, notes: true, product: { select: { name: true, manufacturer: true, model: true, replacementCost: true } }, hireUnits: { where: { backAt: null }, select: { id: true } } } });
  if (!u || u.status !== "available" || u.hireUnits.length) throw new OutInputError("It can't be moved now: it has to be in stock");
  const old = await prisma.asset.findUnique({ where: { number: u.barcode }, select: { id: true } });
  const asset = old
    ? await prisma.asset.update({ where: { id: old.id }, data: { status: "spare", entityId: t.entityId!, type: t.type! } })
    : await prisma.asset.create({ data: { number: u.barcode, entityId: t.entityId!, type: t.type!, name: u.product.name, make: u.product.manufacturer, model: u.product.model, serial: u.serial, boughtAt: u.purchasedAt, cost: u.purchaseCost, replacementValue: u.product.replacementCost, location: u.location, status: "spare", createdById: v.userId } });
  await prisma.rentalUnit.update({ where: { id: u.id }, data: { status: "retired", notes: [u.notes, `Moved to Assets on ${when}`].filter(Boolean).join("\n") } });
  await prisma.assetTransfer.update({ where: { id }, data: { status: "approved", assetId: asset.id, ...stamp } });
  await logEvent(asset.id, "moved", `${old ? "Back" : "Moved"} from Kit and stock (${u.product.name}), approved by ${v.name ?? "a director"}. Same label: ${u.barcode}.${t.financeNeeded ? " Finance told." : ""}`, v);
  if (!old) { const { addTypeChecks } = await import("@/lib/assetChecks"); await addTypeChecks(asset.id, t.type!, v); }
  return t;
}

async function isFinance(userId: number | null, role: string) {
  if (role === "admin") return true;
  const u = await prisma.user.findUnique({ where: { id: userId ?? 0 }, select: { role: true, permissions: true } });
  return financeLevel(u?.role, u?.permissions) === "full";
}

export async function financeDone(id: number, v: AssetViewer) {
  if (!(await isFinance(v.userId, v.role))) throw new OutInputError("Finance marks it done in Sage");
  const t = await prisma.assetTransfer.findUnique({ where: { id } });
  if (!t) return null;
  if (t.status !== "approved" || !t.financeNeeded || t.financeDoneAt) throw new OutInputError("Nothing for Finance to do on it");
  await prisma.assetTransfer.update({ where: { id }, data: { financeDoneAt: new Date(), financeDoneBy: v.name } });
  if (t.assetId) await logEvent(t.assetId, "moved", "Finance updated the Sage fixed asset for the move", v);
  return t;
}

export async function movesList(v: AssetViewer) {
  const list = await prisma.assetTransfer.findMany({ orderBy: { id: "desc" }, take: 100 });
  return { list, isDirector: v.isDirector, isFinance: await isFinance(v.userId, v.role) };
}

/** Waiting on you: moves to approve (directors) and Sage changes to make (Finance). */
export async function movesWaitingFor(userId: number, role: string) {
  const items: { text: string; detail: string; href: string; at: string }[] = [];
  if (role === "admin") {
    for (const t of await prisma.assetTransfer.findMany({ where: { status: "pending" } })) items.push({ text: `Approve the move: ${t.label}`, detail: `${t.reason} · asked by ${t.requestedByName ?? "someone"}`, href: "/assets/out#moves", at: t.requestedAt.toISOString() });
  }
  if (await isFinance(userId, role)) {
    for (const t of await prisma.assetTransfer.findMany({ where: { status: "approved", financeNeeded: true, financeDoneAt: null } })) items.push({ text: `Update Sage for the move: ${t.label}`, detail: t.direction === "to_kit" ? "It's now hire kit: change or close its fixed asset in Sage" : "It's now a company asset: add or change its fixed asset in Sage", href: "/assets/out#moves", at: (t.decidedAt ?? t.requestedAt).toISOString() });
  }
  return items;
}
