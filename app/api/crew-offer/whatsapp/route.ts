// Replies to the crew availability WhatsApp come back here from Meta (12 Dec 2026). It sits under
// /api/crew-offer/, which is public (crew offer links), because Meta calls it without a login; it checks
// Meta's signature itself (WHATSAPP_APP_SECRET), and Meta's one-off set-up check (WHATSAPP_VERIFY_TOKEN).
//   - "Yes, I'm free" / "Can't do it" answer the offer, just like their link, and the PM is told.
//   - "Stop WhatsApps": we never WhatsApp them again.
//   - Anything typed goes on their latest open offer as their note.
// Always answers 200 once the signature is right, so Meta doesn't keep resending.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseCrewReply, signatureOk, waNumber } from "@/lib/whatsappRules";
import { stopCrewWhatsApp, whatsappReply } from "@/lib/whatsapp";
import { loadOffer, answerOffer, noteOnOffer } from "@/lib/crewOfferAnswer";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const verify = process.env.WHATSAPP_VERIFY_TOKEN;
  if (verify && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === verify) {
    return new NextResponse(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Not allowed" }, { status: 403 });
}

type Msg = { from?: string; type?: string; button?: { payload?: string }; interactive?: { button_reply?: { id?: string } }; text?: { body?: string } };

/** Their newest offer that can still be answered, found by the number they wrote from. */
async function latestOpenOffer(from: string) {
  const crew = await prisma.crew.findMany({ where: { phone: { not: null } }, select: { id: true, phone: true } });
  const ids = crew.filter(c => waNumber(c.phone) === from).map(c => c.id);
  if (!ids.length) return null;
  const o = await prisma.crewOffer.findFirst({ where: { crewId: { in: ids }, status: { in: ["offered", "available", "unavailable"] } }, orderBy: { sentAt: "desc" }, select: { token: true } });
  return o ? loadOffer(o.token) : null;
}

async function handle(m: Msg) {
  const from = m.from && /^\d{8,15}$/.test(m.from) ? m.from : null;
  if (!from) return;
  const reply = parseCrewReply(m.button?.payload ?? m.interactive?.button_reply?.id);
  if (reply?.kind === "stop") {
    await stopCrewWhatsApp(reply.crewId);
    await whatsappReply(from, "Done: we won't send you WhatsApp messages any more. You'll still get our emails.");
    return;
  }
  if (reply?.kind === "offer") {
    const o = await loadOffer(reply.token);
    if (!o) return whatsappReply(from, "Sorry, that job has been withdrawn.");
    const refused = await answerOffer(o, reply.answer, null, "WhatsApp");
    await whatsappReply(from, refused ?? (reply.answer === "available" ? "Thanks: you've said you're available. We'll be in touch to confirm." : "Thanks for letting us know you can't do it."));
    return;
  }
  if (m.type === "text" && m.text?.body) {
    const o = await latestOpenOffer(from);
    if (o) await noteOnOffer(o, m.text.body);
  }
}

export async function POST(req: Request) {
  const raw = await req.text();
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return NextResponse.json({ error: "Not set up" }, { status: 503 });
  if (!(await signatureOk(raw, req.headers.get("x-hub-signature-256"), secret))) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  let body: { entry?: { changes?: { value?: { messages?: Msg[] } }[] }[] };
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ ok: true }); }
  for (const e of body.entry ?? []) for (const c of e.changes ?? []) for (const m of c.value?.messages ?? []) {
    try { await handle(m); } catch (err) { console.error("[whatsapp] reply", err instanceof Error ? err.message : err); }
  }
  return NextResponse.json({ ok: true });
}
