// Crew app, Me › Insurance (8 Dec 2026): their public liability insurance, and adding the new one when it
// renews (form: provider, policyNo, coverType, expiresAt, file = a photo or PDF of the certificate).
import { NextRequest, NextResponse } from "next/server";
import { crewAppUser } from "@/lib/crewApp";
import { readInsurance } from "@/lib/crewInsuranceCore";
import { checkCertificate, ownInsurance, saveOwnInsurance } from "@/lib/crewInsurance";

export const dynamic = "force-dynamic";

export async function GET() {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  return NextResponse.json({ insurance: await ownInsurance(u.crew.id) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const u = await crewAppUser();
  if ("error" in u) return u.error;
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Fill in the form first" }, { status: 400 });
  const i = readInsurance(Object.fromEntries(["provider", "policyNo", "coverType", "expiresAt"].map(k => [k, form.get(k)])));
  if ("error" in i) return NextResponse.json({ error: i.error }, { status: 400 });
  const f = checkCertificate(form.get("file"));
  if ("error" in f) return NextResponse.json({ error: f.error }, { status: 400 });
  const r = await saveOwnInsurance(u.crew.id, i.insurance, f.file);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ insurance: await ownInsurance(u.crew.id) }, { status: 201 });
}
