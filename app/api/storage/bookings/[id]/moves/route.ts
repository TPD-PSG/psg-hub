// Storage, stage 4 (9 Dec 2026): items moving.
//  { action: "finish", moveId, staff, hours, signedBy, sendClient }: finish a check-in (and email the
//    client their inventory if asked).
//  { action: "out", itemIds, date, staff, hours, signedBy, note, requestId? }: loading out; staff and
//    hours are what the loading-out charge is billed on.
//  { action: "back", itemIds, date, staff, hours, conditions: { [itemId]: "good"|"marked"|"damaged" } }:
//    items back from a show, condition checked.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { storageViewer } from "@/lib/storageServer";
import { sendEmail, mailConfigured } from "@/lib/mail";
import { CONDITIONS, isCondition, ItemInputError, whereText } from "@/lib/storageItemsCore";
import { bookingForItems, bookingItems, idOf, itemError } from "@/lib/storageItemsServer";
import { tellClientUsers } from "@/lib/storageItemsMail";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function staffHours(body: Record<string, unknown>) {
  const staff = body.staff == null || body.staff === "" ? 0 : Number(body.staff);
  const hours = body.hours == null || body.hours === "" ? 0 : Number(body.hours);
  if (!Number.isInteger(staff) || staff < 0 || staff > 50) throw new ItemInputError("Staff is how many people, 0 to 50");
  if (!Number.isFinite(hours) || hours < 0 || hours > 48) throw new ItemInputError("Hours is how long it took, 0 to 48");
  return { staff, hours: Math.round(hours * 4) / 4 };
}

const dateOf = (v: unknown) => {
  const d = typeof v === "string" && v ? new Date(v) : new Date();
  if (Number.isNaN(d.getTime())) throw new ItemInputError("Pick a date");
  return d;
};
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const v = await storageViewer();
  if ("error" in v) return v.error;
  const id = idOf((await params).id);
  const body = await req.json().catch(() => ({}));
  const b = id ? await bookingForItems(id) : null;
  if (!b) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    if (body.action === "finish") {
      const move = await prisma.storageMove.findFirst({ where: { id: Number(body.moveId) || 0, bookingId: b.id, direction: "in" }, select: { id: true, finishedAt: true, _count: { select: { items: true } } } });
      if (!move) throw new ItemInputError("That check-in isn't on this booking");
      if (move.finishedAt) return NextResponse.json({ error: "That check-in is already finished" }, { status: 409 });
      const { staff, hours } = staffHours(body);
      await prisma.storageMove.update({ where: { id: move.id }, data: { staff, hours, signedBy: text(body.signedBy, 120), note: text(body.note, 500), finishedAt: new Date() } });
      let emailed: string | null = null;
      if (body.sendClient) emailed = await sendInventory(b.id);
      return NextResponse.json({ emailed, ...(await bookingItems(b.id)) });
    }

    if (body.action === "out" || body.action === "back") {
      const ids: number[] = Array.isArray(body.itemIds) ? [...new Set(body.itemIds.map(Number).filter(Number.isInteger))] as number[] : [];
      if (!ids.length) throw new ItemInputError(body.action === "out" ? "Tick the items going out" : "Tick the items coming back");
      const items = await prisma.storageItem.findMany({ where: { id: { in: ids }, bookingId: b.id }, select: { id: true, code: true, status: true } });
      if (items.length !== ids.length) throw new ItemInputError("Some of those items aren't on this booking");
      const want = body.action === "out" ? "in" : "out";
      const wrong = items.filter(i => i.status !== want);
      if (wrong.length) throw new ItemInputError(`${wrong.map(i => i.code).join(", ")} ${body.action === "out" ? "isn't in store" : "isn't out"}`);
      const conds: Record<string, unknown> = body.conditions && typeof body.conditions === "object" ? body.conditions : {};
      if (body.action === "back") for (const i of items) if (conds[i.id] != null && !isCondition(conds[i.id])) throw new ItemInputError("Condition is good, marked or damaged");
      const { staff, hours } = staffHours(body);
      let request: { id: number } | null = null;
      if (body.action === "out" && body.requestId != null) {
        request = await prisma.storageItemRequest.findFirst({ where: { id: Number(body.requestId) || 0, bookingId: b.id, status: "open" }, select: { id: true } });
        if (!request) throw new ItemInputError("That request isn't open on this booking");
      }
      const move = await prisma.storageMove.create({
        data: {
          bookingId: b.id, direction: body.action, date: dateOf(body.date), staff, hours, signedBy: text(body.signedBy, 120), note: text(body.note, 500),
          finishedAt: new Date(), createdById: v.userId,
          items: { create: items.map(i => ({ itemId: i.id, condition: body.action === "back" && isCondition(conds[i.id]) ? String(conds[i.id]) : null })) },
        },
        select: { id: true },
      });
      // Claim each item's status so two people can't move the same item twice
      for (const i of items) {
        const data: Record<string, unknown> = { status: body.action === "out" ? "out" : "in" };
        if (body.action === "back" && isCondition(conds[i.id])) data.condition = String(conds[i.id]);
        await prisma.storageItem.updateMany({ where: { id: i.id, status: want }, data });
      }
      if (request) await prisma.storageItemRequest.update({ where: { id: request.id }, data: { status: "done", moveId: move.id } });
      return NextResponse.json({ moveId: move.id, ...(await bookingItems(b.id)) }, { status: 201 });
    }
    throw new ItemInputError("Finish a check-in, load out, or bring items back");
  } catch (e) { return itemError(e); }
}

/** The client's inventory by email: every item, its condition and where it is, and their login link. */
async function sendInventory(bookingId: number) {
  const b = await prisma.storageBooking.findUnique({ where: { id: bookingId }, select: { number: true, contactEmail: true, contactName: true, clientId: true, client: { select: { name: true, billingEmail: true } }, items: { where: { status: "in" }, orderBy: { code: "asc" }, select: { code: true, name: true, quantity: true, condition: true, conditionNote: true, position: true, status: true, space: { select: { code: true } } } } } });
  if (!b) return null;
  const to = b.contactEmail ?? b.client?.billingEmail ?? null;
  const base = process.env.NEXTAUTH_URL ?? "";
  if (b.clientId) await tellClientUsers(b.clientId, `Your items are in storage: ${b.number}`, `${b.items.length} item${b.items.length === 1 ? "" : "s"} checked in. See them with photos in your storage.`);
  if (!to || !mailConfigured()) return null;
  const rows = b.items.map(i => `<tr><td style="padding:4px 8px;font-family:monospace">${esc(i.code)}</td><td style="padding:4px 8px">${esc(i.name)}${i.quantity > 1 ? ` × ${i.quantity}` : ""}</td><td style="padding:4px 8px">${esc(CONDITIONS[i.condition as keyof typeof CONDITIONS] ?? i.condition)}${i.conditionNote ? `: ${esc(i.conditionNote)}` : ""}</td><td style="padding:4px 8px">${esc(whereText(i))}</td></tr>`).join("");
  const html = `<p>Hello${b.contactName ? ` ${esc(b.contactName)}` : ""},</p><p>Your items are checked in to storage on booking ${esc(b.number)}. Here is what we have, the condition each arrived in, and where it is.</p>
<table style="border-collapse:collapse;font-size:14px"><tr><th align="left" style="padding:4px 8px">Code</th><th align="left" style="padding:4px 8px">Item</th><th align="left" style="padding:4px 8px">Condition</th><th align="left" style="padding:4px 8px">Where</th></tr>${rows}</table>
<p>Each item has a QR label with its code. If anything here doesn't match what you sent, tell us within 7 days.</p>${base ? `<p>See your items with photos, and ask for them out, at <a href="${base}/my-storage">${base}/my-storage</a>.</p>` : ""}<p>Production Solutions Group</p>`;
  try { await sendEmail({ to, subject: `Your storage inventory: ${b.number}`, html }); return to; } catch (e) { console.error("[storage inventory] email", e instanceof Error ? e.message : e); return null; }
}
