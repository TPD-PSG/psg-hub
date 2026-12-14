// GDPR (14 Dec 2026), admins only. GET ?email= what's held; POST { email, action: "export" } a download;
// POST { email, action: "erase", confirm: "ERASE" } erase it. Both are in the audit log, without the email.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { audit } from "@/lib/audit";
import { cleanEmail } from "@/lib/gdprCore";
import { erasePerson, exportPerson, findPerson } from "@/lib/gdpr";

export const dynamic = "force-dynamic";

async function admin() {
  const session = await auth();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if ((session.user as { role?: string }).role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  return { session, me: Number((session.user as { id?: string }).id) };
}

export async function GET(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const email = cleanEmail(new URL(req.url).searchParams.get("email"));
  if (!email) return NextResponse.json({ error: "Type their email address" }, { status: 400 });
  const { found } = await findPerson(email);
  return NextResponse.json({
    email,
    found: found.map(f => ({ label: f.label, erase: f.erase, count: f.rows.length, names: [...new Set(f.rows.map(r => String(r.name ?? r.personName ?? "")).filter(Boolean))].slice(0, 5) })),
  });
}

export async function POST(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const body = await req.json().catch(() => ({}));
  const email = cleanEmail(body.email);
  if (!email) return NextResponse.json({ error: "Type their email address" }, { status: 400 });
  if (body.action === "export") {
    const data = await exportPerson(email);
    const n = Object.values(data.records).reduce((t, r) => t + r.length, 0);
    await audit({ area: "privacy", action: "exported", targetType: "person", label: "Downloaded one person's data", detail: `${n} record${n === 1 ? "" : "s"}` }, a.session);
    return new NextResponse(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="personal-data-${new Date().toISOString().slice(0, 10)}.json"` } });
  }
  if (body.action === "erase") {
    if (body.confirm !== "ERASE") return NextResponse.json({ error: "Type ERASE to confirm" }, { status: 400 });
    const r = await erasePerson(email, a.me);
    if ("error" in r) return NextResponse.json(r, { status: 409 });
    const detail = Object.entries(r.done).map(([k, n]) => `${k}: ${n}`).join("; ") || "nothing to erase";
    await audit({ area: "privacy", action: "erased", targetType: "person", label: "Erased one person's data", detail: `${detail}${r.kept.length ? `. Kept: ${r.kept.join("; ")}` : ""}` }, a.session);
    return NextResponse.json(r);
  }
  return NextResponse.json({ error: "Say whether to export or erase" }, { status: 400 });
}
