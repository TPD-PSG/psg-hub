// One weekly offer (rentals website stage 4, 11 Dec 2026). PATCH { startsOn?, endsOn?, allPct?,
// items?: [{ productId, pct }], status?: "approved" | "draft" }: an approved offer shows on the
// website straight away (for its dates); back to draft takes it off. DELETE: gone.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { staffForEntity, notFound, bad } from "@/lib/rentalAccess";
import { pingRentalsSites } from "@/lib/rentalsWeb";
import { checkOfferDates, readPct, ukToday } from "@/lib/rentalOffersCore";
import { OFFER_SELECT } from "@/lib/rentalOfferApi";

const load = (id: number) => (Number.isInteger(id) ? prisma.rentalOffer.findUnique({ where: { id }, select: { id: true, entityId: true, status: true, startsOn: true, endsOn: true } }) : null);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await load(parseInt((await params).id));
  if (!o) return notFound();
  const a = await staffForEntity(o.entityId);
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};
  if ("startsOn" in b || "endsOn" in b) {
    const from = b.startsOn ?? ymd(o.startsOn), to = b.endsOn ?? ymd(o.endsOn);
    const err = checkOfferDates(from, to, ukToday());
    if (err) return bad(err);
    data.startsOn = new Date(`${from}T00:00:00Z`); data.endsOn = new Date(`${to}T00:00:00Z`);
  }
  if ("allPct" in b) {
    if (b.allPct !== null && b.allPct !== "" && readPct(b.allPct) == null) return bad("The % off for all must be between 1 and 90");
    data.allPct = readPct(b.allPct);
  }
  let items: { productId: number; pct: number | null }[] | null = null;
  if (Array.isArray(b.items)) {
    items = [];
    for (const it of b.items as { productId?: unknown; pct?: unknown }[]) {
      const productId = Number(it?.productId);
      if (!Number.isInteger(productId) || productId <= 0) return bad("Pick the kit again");
      if (it.pct !== null && it.pct !== undefined && it.pct !== "" && readPct(it.pct) == null) return bad("Each % off must be between 1 and 90");
      if (!items.some(x => x.productId === productId)) items.push({ productId, pct: readPct(it.pct) });
    }
    const mine = await prisma.rentalProduct.count({ where: { id: { in: items.map(i => i.productId) }, entityId: o.entityId } });
    if (mine !== items.length) return bad("Some of that kit isn't in this space");
  }
  if ("status" in b) {
    if (!["approved", "draft"].includes(b.status)) return bad("Approve it or put it back to draft");
    data.status = b.status;
    data.approvedAt = b.status === "approved" ? new Date() : null;
    data.approvedById = b.status === "approved" ? a.user.userId : null;
  }
  const nextStatus = (data.status as string | undefined) ?? o.status;
  if (nextStatus === "approved") {
    // Nothing to offer: can't approve. Kit set by the new items, or what's on it.
    const n = items ? items.length : await prisma.rentalOfferItem.count({ where: { offerId: o.id } });
    if (!n) return bad("Add some kit to the offer first");
    const all = "allPct" in data ? data.allPct : (await prisma.rentalOffer.findUnique({ where: { id: o.id }, select: { allPct: true } }))!.allPct;
    const noPct = items ? items.filter(i => i.pct == null).length : await prisma.rentalOfferItem.count({ where: { offerId: o.id, pct: null } });
    if (noPct && all == null) return bad(`${noPct} item${noPct === 1 ? " has" : "s have"} no % off: set one, or a % for all`);
  }
  await prisma.$transaction(async tx => {
    if (Object.keys(data).length) await tx.rentalOffer.update({ where: { id: o.id }, data });
    if (items) {
      const keep = items.map(i => i.productId);
      await tx.rentalOfferItem.deleteMany({ where: { offerId: o.id, productId: { notIn: keep } } });
      for (const i of items) await tx.rentalOfferItem.upsert({ where: { offerId_productId: { offerId: o.id, productId: i.productId } }, create: { offerId: o.id, productId: i.productId, pct: i.pct }, update: { pct: i.pct } });
    }
  });
  if (o.status === "approved" || nextStatus === "approved") pingRentalsSites();
  return NextResponse.json({ offer: await prisma.rentalOffer.findUnique({ where: { id: o.id }, select: OFFER_SELECT }) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await load(parseInt((await params).id));
  if (!o) return notFound();
  const a = await staffForEntity(o.entityId);
  if ("error" in a) return a.error;
  await prisma.rentalOffer.delete({ where: { id: o.id } });
  if (o.status === "approved") pingRentalsSites();
  return NextResponse.json({ ok: true });
}
