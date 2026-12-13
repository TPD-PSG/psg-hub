// Companies House look-up for staff (13 Dec 2026). GET ?q=name → matching companies; GET ?number=02203926 →
// that company's registered office. { on: false } when the live server has no Companies House key.
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { companiesHouseOn, companyProfile, searchCompanies } from "@/lib/companiesHouse";
import { companyNumberOf } from "@/lib/clients";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const role = (session.user as { role?: string }).role;
  if (role !== "admin" && role !== "member") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!companiesHouseOn()) return NextResponse.json({ on: false, companies: [] });
  const sp = req.nextUrl.searchParams;
  try {
    const num = sp.get("number");
    if (num) {
      const n = companyNumberOf(num);
      if (!n) return NextResponse.json({ error: "That isn't a company number" }, { status: 400 });
      const c = await companyProfile(n);
      return c ? NextResponse.json({ on: true, company: c }) : NextResponse.json({ error: "Companies House has no company with that number" }, { status: 404 });
    }
    const q = (sp.get("q") ?? "").trim().slice(0, 100);
    if (q.length < 2) return NextResponse.json({ on: true, companies: [] });
    return NextResponse.json({ on: true, companies: await searchCompanies(q) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error && e.message !== "off" ? e.message : "Couldn't reach Companies House" }, { status: 502 });
  }
}
