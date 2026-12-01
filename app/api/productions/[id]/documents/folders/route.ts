// A production's document folders (1 Dec 2026): POST { path } saves a new, empty folder so it
// shows straight away ("Contracts", or "Contracts/Crew" inside another).
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireProductionAccess } from "@/lib/access";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requireProductionAccess(id, "documents");
  if ("error" in access) return access.error;
  const b = await req.json().catch(() => ({}));
  const parts = (typeof b.path === "string" ? b.path : "").split("/").map((p: string) => p.trim().replace(/\s+/g, " ")).filter(Boolean);
  if (!parts.length) return NextResponse.json({ error: "Name the folder" }, { status: 400 });
  if (parts.length > 2) return NextResponse.json({ error: "Folders go one level deep" }, { status: 400 });
  if (parts.some((p: string) => p.length > 80)) return NextResponse.json({ error: "Keep folder names under 80 characters" }, { status: 400 });
  const path = parts.join("/");
  if (path === "General") return NextResponse.json({ error: "General is already there" }, { status: 409 });
  const productionId = Number(id);
  const taken = (await prisma.documentFolder.count({ where: { productionId, path } })) || (await prisma.productionDocument.count({ where: { productionId, folder: path } }));
  if (taken) return NextResponse.json({ error: `There's already a folder called ${path}` }, { status: 409 });
  await prisma.documentFolder.create({ data: { productionId, path } });
  return NextResponse.json({ path }, { status: 201 });
}
