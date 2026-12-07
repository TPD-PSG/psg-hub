// Crew app (stage 3a, 7 Dec 2026): a person's crew app login from their crew profile. GET where they
// are (has the app, invited, or not yet); POST sends the invite (or links a crew login already on
// their email). Crew area only (the proxy), and only people who can edit crew.
import { NextResponse } from "next/server";
import { crewUser } from "@/lib/crewPeople";
import { appStatus, inviteCrew } from "@/lib/crewApp";

export const dynamic = "force-dynamic";
const idOf = async (params: Promise<{ id: string }>) => Number((await params).id);

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  const s = await appStatus(await idOf(params));
  return s ? NextResponse.json(s) : NextResponse.json({ error: "Not found" }, { status: 404 });
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await crewUser();
  if ("error" in u) return u.error;
  if (!u.canEdit) return NextResponse.json({ error: "You can't change crew" }, { status: 403 });
  const id = await idOf(params);
  if (!Number.isInteger(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = await inviteCrew(id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ ...r, ...(await appStatus(id)) });
}
