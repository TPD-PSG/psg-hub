// Events stage 2.5: an event contract or variation to sign, public (the random code is the key). GET the document;
// POST { agree, name, position?, signature } to sign it. The events lead is told in the Hub.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { publicContract, signContract } from "@/lib/eventContracts";
import { notify } from "@/lib/clientPortal";
import { audit } from "@/lib/audit";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const c = await publicContract((await params).code);
  return c ? NextResponse.json(c, { headers: { "Cache-Control": "no-store" } }) : NextResponse.json({ error: "This signing link isn't working any more. Please reply to the email it came in." }, { status: 404 });
}

export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
  const out = await signContract((await params).code, ((await req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>, ip);
  if ("error" in out) return NextResponse.json({ error: out.error }, { status: out.status });
  const e = await prisma.eventRecord.findUnique({ where: { id: out.eventRecordId }, select: { id: true, eventsLeadId: true, productionId: true, production: { select: { name: true } } } });
  if (e) {
    await notify([e.eventsLeadId], { title: `${e.production.name}: ${out.title} signed`, body: "Signed online by the client", link: `/events/${e.id}?section=contract` }).catch(() => null);
    await audit({ area: "productions", action: `event ${out.kind} signed`, targetType: "production", targetId: e.productionId, productionId: e.productionId, label: out.title }, null).catch(() => null);
  }
  return NextResponse.json(await publicContract((await params).code));
}
