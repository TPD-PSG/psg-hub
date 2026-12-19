// Events stage 4.4: one sponsor. GET opens their logo. PUT their details (status invoiced or paid dates itself), or
// { logo: { name, dataUrl } } uploads a logo to approve, { logoDecision: "approved" | "changes", note } decides it.
// DELETE takes them off.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { saveFile, loadFile } from "@/lib/storage";
import { fileHeaders } from "@/lib/fileHeaders";
import { readFundFile } from "@/lib/eventFunds";
import { incomeJson, loadIncome } from "@/lib/eventIncome";
import { readSponsor } from "@/lib/eventIncomeCore";

type P = { params: Promise<{ id: string; sid: string }> };
async function load(p: P["params"], edit: boolean) {
  const { id, sid } = await p;
  const got = await loadIncome(id, edit);
  if ("error" in got) return got;
  const s = await prisma.eventSponsor.findFirst({ where: { id: Number(sid) || 0, eventRecordId: got.event.id } });
  if (!s) return { error: NextResponse.json({ error: "That sponsor isn't on this event" }, { status: 404 }) };
  return { ...got, s };
}

export async function GET(_req: NextRequest, { params }: P) {
  const got = await load(params, false);
  if ("error" in got) return got.error;
  const buf = got.s.logoName && got.s.logoMime ? await loadFile(got.s.logoKey, got.s.logoData).catch(() => null) : null;
  if (!buf) return NextResponse.json({ error: "No logo" }, { status: 404 });
  return new NextResponse(new Uint8Array(buf), { headers: fileHeaders(got.s.logoMime!, got.s.logoName!) });
}

export async function PUT(req: NextRequest, { params }: P) {
  const got = await load(params, true);
  if ("error" in got) return got.error;
  const b = ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
  if (b.logo !== undefined) {
    const f = readFundFile(b.logo);
    if (!f || "error" in f) return NextResponse.json({ error: f ? "Logos need to be a PDF or a picture" : "Choose the logo" }, { status: 400 });
    const saved = await saveFile("event-sponsors", f.name, f.buffer, f.mime);
    await prisma.eventSponsor.update({ where: { id: got.s.id }, data: { logoName: f.name, logoMime: f.mime, logoKey: saved.key, logoData: saved.base64 ?? "", logoStatus: "to_approve", logoBy: null, logoNote: null } });
  } else if (b.logoDecision !== undefined) {
    if (got.s.logoStatus !== "to_approve") return NextResponse.json({ error: "There's no logo waiting" }, { status: 400 });
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : "";
    if (b.logoDecision === "changes" && !note) return NextResponse.json({ error: "Say what needs changing" }, { status: 400 });
    if (b.logoDecision !== "approved" && b.logoDecision !== "changes") return NextResponse.json({ error: "Approve it or ask for changes" }, { status: 400 });
    await prisma.eventSponsor.update({ where: { id: got.s.id }, data: { logoStatus: b.logoDecision, logoBy: (await auth())?.user?.name ?? null, logoNote: note || null } });
  } else {
    const s = readSponsor(b, false);
    if ("error" in s) return NextResponse.json({ error: s.error }, { status: 400 });
    const dates = s.status === "invoiced" && !got.s.invoicedAt ? { invoicedAt: new Date() } : s.status === "paid" ? { paidAt: got.s.paidAt ?? new Date(), invoicedAt: got.s.invoicedAt ?? new Date() } : s.status && s.status !== "paid" ? { paidAt: null } : {};
    await prisma.eventSponsor.update({ where: { id: got.s.id }, data: { ...s, ...dates } });
  }
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}

export async function DELETE(_req: NextRequest, { params }: P) {
  const got = await load(params, true);
  if ("error" in got) return got.error;
  await prisma.eventSponsor.delete({ where: { id: got.s.id } });
  return NextResponse.json(await incomeJson(got.event.id, got.v.eventsRole));
}
