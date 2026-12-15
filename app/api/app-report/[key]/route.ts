// Apps development stage 5 (15 Dec 2026): an app's public "report a problem or idea" form (no sign-in). Robots are
// caught by an empty hidden box; each address may send 5 an hour and the whole form 60 an hour. Nothing about the
// app comes back beyond "thanks".
import { NextResponse } from "next/server";
import { allowUse } from "@/lib/rate-limit";
import { clientIp } from "@/lib/clientIp";
import { submitPublicReport } from "@/lib/devApps";
import { parsePublicReport } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const key = (await ctx.params).key;
  if (!/^[a-z0-9-]{2,40}$/.test(key)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const ip = clientIp(req.headers);
  if (!allowUse(`app-report:${ip}`, 5, 3600e3) || !allowUse("app-report:all", 60, 3600e3)) return NextResponse.json({ error: "Too many reports just now. Please try again later." }, { status: 429 });
  const parsed = parsePublicReport(await req.json().catch(() => null));
  if ("robot" in parsed) return NextResponse.json({ ok: true }); // say thanks, keep nothing
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  const ok = await submitPublicReport(key, parsed.report);
  return ok ? NextResponse.json({ ok: true }, { status: 201 }) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
