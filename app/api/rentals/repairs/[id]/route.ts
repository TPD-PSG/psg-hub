// One repair (3 Dec 2026). PATCH { action }:
//   update { fault?, cost?, workDone? } · send { supplierName | supplierId, sentAt? } · back { backAt? }
//   fixed { workDone?, cost?, retestBy? } (retestBy records a pass on each check it had failed)
//   write_off { workDone? } (the unit is retired) · reopen · charge { amount } (a damage charge on the hire)
import { settledReason } from "@/lib/financeFlags";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad, text, money, parseDay } from "@/lib/rentalAccess";
import { REPAIR_INCLUDE, afterRepairClosed, checkStates, recordCheck } from "@/lib/rentalRepairs";

const load = (id: number) => prisma.rentalRepair.findUnique({ where: { id }, include: { ...REPAIR_INCLUDE, unit: { select: { id: true, barcode: true, status: true, product: { select: { name: true, checks: true } } } } } });
const out = async (id: number) => NextResponse.json(await prisma.rentalRepair.findUnique({ where: { id }, include: REPAIR_INCLUDE }));
const midnight = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const r = await load(parseInt((await params).id));
  if (!r) return notFound();
  const a = await staffForEntity(r.entityId);
  if ("error" in a) return a.error;
  const userId = a.user.userId;
  const b = await req.json().catch(() => ({}));
  const open = r.status === "open";
  const details = () => {
    const d: Record<string, unknown> = {};
    if ("fault" in b) { const f = text(b.fault, 1000); if (!f) return { error: "Say what's wrong with it" }; d.fault = f; }
    if ("workDone" in b) d.workDone = text(b.workDone, 1000);
    if ("cost" in b) { const c = money(b.cost); if (c === undefined) return { error: "The cost is a number of pounds" }; d.cost = c; }
    return { d };
  };
  switch (b.action) {
    case "update": {
      const x = details(); if ("error" in x) return bad(x.error!);
      // The repair's cost can't change once Finance has paid it (round 4 audit)
      if ("cost" in x.d && x.d.cost !== r.cost) { const settled = await settledReason({ repairId: r.id }); if (settled) return bad(settled); }
      await prisma.rentalRepair.update({ where: { id: r.id }, data: x.d });
      return out(r.id);
    }
    case "send": {
      if (!open) return bad("This repair is closed");
      let supplierId: number | null = null, supplierName = text(b.supplierName, 120);
      if (b.supplierId) {
        const s = await prisma.supplier.findUnique({ where: { id: Number(b.supplierId) }, select: { id: true, name: true } });
        if (!s) return bad("No such supplier");
        supplierId = s.id; supplierName = s.name;
      }
      if (!supplierName) return bad("Who's it going to?");
      await prisma.rentalRepair.update({ where: { id: r.id }, data: { where: "supplier", supplierId, supplierName, sentAt: (b.sentAt && parseDay(b.sentAt)) || midnight(), backAt: null } });
      return out(r.id);
    }
    case "back": {
      if (r.where !== "supplier" || !r.sentAt) return bad("It hasn't been sent anywhere");
      await prisma.rentalRepair.update({ where: { id: r.id }, data: { backAt: (b.backAt && parseDay(b.backAt)) || midnight() } });
      return out(r.id);
    }
    case "fixed":
    case "write_off": {
      if (!open) return bad("This repair is already closed");
      const x = details(); if ("error" in x) return bad(x.error!);
      if (b.action === "write_off" && !x.d.workDone && !r.workDone) return bad("Say why it can't be repaired");
      // Retested: a pass on each check it had failed, so it can go out again
      const retestBy = b.action === "fixed" ? text(b.retestBy, 120) : null;
      if (retestBy) {
        const failed = ((await checkStates([r.unit.id])).get(r.unit.id) ?? []).filter(c => c.state === "failed");
        for (const f of failed) {
          const check = r.unit.product.checks.find(c => c.id === f.checkId)!;
          await recordCheck({ unit: { id: r.unit.id, barcode: r.unit.barcode, productName: r.unit.product.name, entityId: r.entityId }, check, doneAt: midnight(), passed: true, doneBy: retestBy, notes: "Retested after repair", userId });
        }
      }
      const closed = await prisma.rentalRepair.updateMany({ where: { id: r.id, status: "open" }, data: { ...x.d, status: b.action === "fixed" ? "fixed" : "written_off", closedAt: new Date(), closedById: userId, ...(r.where === "supplier" && !r.backAt ? { backAt: midnight() } : {}) } });
      if (closed.count) await afterRepairClosed(r.unit.id, b.action === "write_off");
      return out(r.id);
    }
    case "reopen": {
      if (open) return bad("It's still open");
      if (r.status === "written_off" && r.unit.status !== "retired") return bad("The unit has been brought back into service: report a new fault instead");
      await prisma.rentalRepair.update({ where: { id: r.id }, data: { status: "open", closedAt: null, closedById: null } });
      await prisma.rentalUnit.updateMany({ where: { id: r.unit.id, status: { in: ["available", "retired"] } }, data: { status: "repair" } });
      return out(r.id);
    }
    case "charge": {
      if (!r.hire) return bad("This repair didn't come from a hire");
      if (r.hire.status === "cancelled") return bad("That hire was cancelled");
      const amount = money(b.amount);
      if (!amount || amount <= 0) return bad("How much should the client be charged?");
      const settled = await settledReason({ hireId: r.hire.id });
      if (settled) return bad(settled);
      // A double click mustn't charge it twice: only if the charged amount is still what this page saw
      if (b.chargedWas !== undefined && Number(b.chargedWas ?? 0) !== (r.chargedAmount ?? 0)) return NextResponse.json({ error: "It's just been charged. Reload to see it." }, { status: 409 });
      const n = await prisma.rentalHireCharge.count({ where: { hireId: r.hire.id } });
      const { count } = await prisma.rentalRepair.updateMany({ where: { id: r.id, chargedAmount: r.chargedAmount }, data: { chargedAmount: Math.round(((r.chargedAmount ?? 0) + amount) * 100) / 100 } });
      if (!count) return NextResponse.json({ error: "It's just been charged. Reload to see it." }, { status: 409 });
      await prisma.$transaction([
        prisma.rentalHireCharge.create({ data: { hireId: r.hire.id, description: `Damage repair: ${r.unit.product.name} ${r.unit.barcode}`.slice(0, 200), quantity: 1, unitPrice: amount, sortOrder: 1000 + n } }),
      ]);
      return out(r.id);
    }
    default: return bad("Update, send, back, fixed, write off, reopen or charge");
  }
}
