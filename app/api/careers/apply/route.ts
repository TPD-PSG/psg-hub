// Recruitment stage 2 (10 Dec 2026): the apply form on the two websites posts here (multipart: job,
// site, name, email, phone, address, rightToWork, portfolio, q0…, consent, cv, work[]). Public, from
// the websites' own addresses only. Bots are turned away by a hidden "website" field and a 2-second
// minimum, and each address may apply 5 times an hour.
import { clientIp } from "@/lib/clientIp";
import { NextRequest, NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { looksLikeBot } from "@/lib/marketingLeadCore";
import { allowedOrigin, applyToJob, type ApplyFile } from "@/lib/recruitmentCareers";

export const dynamic = "force-dynamic";

function cors(res: NextResponse, origin: string | null) {
  if (origin) { res.headers.set("Access-Control-Allow-Origin", origin); res.headers.set("Vary", "Origin"); }
  res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.headers.set("Access-Control-Allow-Headers", "Content-Type");
  return res;
}

export async function OPTIONS(req: NextRequest) {
  return cors(new NextResponse(null, { status: 204 }), allowedOrigin(req.headers.get("origin")));
}

export async function POST(req: NextRequest) {
  const raw = req.headers.get("origin");
  const origin = allowedOrigin(raw);
  if (raw && !origin) return NextResponse.json({ error: "Applications come through the careers pages" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  if (!form) return cors(NextResponse.json({ error: "That form didn't come through: please try again" }, { status: 400 }), origin);
  const fields: Record<string, unknown> = {};
  const files: ApplyFile[] = [];
  for (const [k, v] of form.entries()) {
    if (typeof v === "string") { fields[k] = v; continue; }
    if (!v.size && !v.name) continue;
    const kind = k === "cv" ? "cv" : k === "work" || k === "work[]" ? "work" : null;
    if (!kind) continue;
    files.push({ kind, name: v.name || "file", type: v.type || "application/octet-stream", size: v.size, buffer: Buffer.from(await v.arrayBuffer()) });
  }
  // A bot gets the same reply as a person, so it learns nothing
  if (looksLikeBot(fields)) return cors(NextResponse.json({ ok: true }), origin);
  const ip = clientIp(req.headers);
  // Per email too (round 5 audit): one address gets at most 10 application emails an hour, whoever sends them
  if (!allowUse(`careers-to:${String(fields.email ?? "").trim().toLowerCase()}`, 10, 3600e3)) return cors(NextResponse.json({ ok: true }), origin);
  if (!allowUse(`careers-apply:${ip}`, 5, 3600e3)) return cors(NextResponse.json({ error: "We've had a few applications from you already. Please email us instead." }, { status: 429 }), origin);
  const r = await applyToJob(String(fields.job ?? ""), fields, files);
  if ("declined" in r) return cors(NextResponse.json({ declined: r.declined }), origin);
  if ("error" in r) return cors(NextResponse.json({ error: r.error, field: r.field ?? null }, { status: r.status }), origin);
  return cors(NextResponse.json({ ok: true }, { status: 201 }), origin);
}
