// Crew app (stage 4b part 4, 7 Dec 2026): a freelancer's purchase orders. GET them with what they've
// invoiced on each; POST (form: poId, reference, net, vat, issueDate, file = their invoice as a PDF
// or photo) sends an invoice against one, for the PM to approve. Freelancers only (crew are self-billed).
import { NextRequest, NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { INVOICE_MAX, INVOICE_TYPES, myPos, sendInvoice } from "@/lib/freelancerPos";
import { readFreelancerInvoice } from "@/lib/freelancerPoCore";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  if (u.crew.workerType !== "freelancer") return NextResponse.json({ pos: [] });
  return NextResponse.json({ pos: await myPos(u.crew.id) });
}

export async function POST(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  if (u.crew.workerType !== "freelancer") return NextResponse.json({ error: "Crew are paid by self-billed invoice: there's nothing to send" }, { status: 409 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Fill in the form first" }, { status: 400 });
  const r = readFreelancerInvoice({ reference: form.get("reference"), net: form.get("net"), vat: form.get("vat"), issueDate: form.get("issueDate") });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Add your invoice as a PDF or photo" }, { status: 400 });
  if (!INVOICE_TYPES.includes(file.type)) return NextResponse.json({ error: "Upload a PDF or a photo" }, { status: 400 });
  if (file.size > INVOICE_MAX) return NextResponse.json({ error: "That file is over 10 MB" }, { status: 400 });
  const s = await sendInvoice(u.crew.id, u.userId, Number(form.get("poId")), r.data, file);
  if ("error" in s) return NextResponse.json({ error: s.error }, { status: s.status });
  return NextResponse.json({ check: s.check, pos: await myPos(u.crew.id) }, { status: 201 });
}
