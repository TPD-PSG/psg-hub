// Recruitment stage 5 (10 Dec 2026): an applicant's offer and onboarding. GET the panel; POST JSON
// { action: save | ask | approve | send_back | send | withdraw | item | referee | request_ref |
// send_form | make_staff, … }; a form (multipart: file) adds a copy of their right to work documents.
import { NextResponse } from "next/server";
import { recMe } from "@/lib/recruitment";
import { addReferee, addRightToWork, makeStaffNow, offerAction, offerPanel, onboardItem, requestReference, saveOffer, sendStarterForm, staffFilesOf } from "@/lib/recruitmentOffers";

type Ctx = { params: Promise<{ id: string }> };
const deny = (s: 401 | 403) => NextResponse.json({ error: s === 401 ? "Unauthorized" : "Forbidden" }, { status: s });

export async function GET(_req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const id = Number((await params).id);
  const p = await offerPanel(me, id);
  return p ? NextResponse.json({ ...p, staffFiles: await staffFilesOf(me, id) }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(req: Request, { params }: Ctx) {
  const me = await recMe();
  if ("status" in me) return deny(me.status);
  const id = Number((await params).id);
  let r;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    const f = form?.get("file");
    if (!form || !f || typeof f === "string" || !f.size) return NextResponse.json({ error: "Choose a file" }, { status: 400 });
    r = await addRightToWork(me, id, { name: f.name || "file", type: f.type || "application/octet-stream", size: f.size, buffer: Buffer.from(await f.arrayBuffer()) });
  } else {
    const b = (await req.json().catch(() => ({}))) ?? {};
    const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 1000) : null;
    switch (b.action) {
      case "save": r = await saveOffer(me, id, Number(b.offerId) || null, b); break;
      case "ask": case "approve": case "send_back": case "send": case "withdraw": r = await offerAction(me, id, Number(b.offerId), b.action, note); break;
      case "item": r = await onboardItem(me, id, b); break;
      case "referee": r = await addReferee(me, id, b); break;
      case "request_ref": r = await requestReference(me, id, Number(b.refId)); break;
      case "send_form": r = await sendStarterForm(me, id); break;
      case "make_staff": r = await makeStaffNow(me, id); break;
      default: return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  }
  return "error" in r ? NextResponse.json({ error: r.error }, { status: r.status }) : NextResponse.json(r);
}
