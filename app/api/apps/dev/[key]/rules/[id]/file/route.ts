// Apps development stage 8 (15 Dec 2026): download a legal document version's file. Needs the Apps tick.
import { NextResponse } from "next/server";
import { requireApps } from "@/lib/appsFeed";
import { getDevApp } from "@/lib/devApps";
import { docFile } from "@/lib/devRules";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ key: string; id: string }> }) {
  const who = await requireApps("view");
  if ("error" in who) return who.error;
  const { key, id } = await ctx.params;
  const app = await getDevApp(key);
  const f = app && Number.isInteger(Number(id)) ? await docFile(app.id, Number(id)) : null;
  if (!f) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const name = f.name.replace(/[^\w .()-]/g, "_");
  return new NextResponse(new Uint8Array(f.data), { headers: {
    "content-type": f.mime, "content-disposition": `attachment; filename="${name}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff",
  } });
}
