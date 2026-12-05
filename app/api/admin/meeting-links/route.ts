// Hub Settings → Teams and Zoom links (meeting polls stage 5): whether each is set up (GET), and
// POST { provider } to check the connection works. The check only reads; no meeting is made.
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { checkOnline, linksReady, type Provider } from "@/lib/onlineMeetings";
import { mailConfigured } from "@/lib/mail";
import { allowUse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function admin() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  if (!u?.id) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (u.role !== "admin") return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  return { userId: Number(u.id) };
}

const status = () => {
  const r = linksReady();
  return { teams: { ready: r.teams, microsoft365: mailConfigured() }, zoom: { ready: r.zoom } };
};

export async function GET() {
  const a = await admin();
  if ("error" in a) return a.error;
  return NextResponse.json(status());
}

export async function POST(req: Request) {
  const a = await admin();
  if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const provider: Provider | null = b.provider === "teams" || b.provider === "zoom" ? b.provider : null;
  if (!provider) return NextResponse.json({ error: "Teams or Zoom?" }, { status: 400 });
  if (!allowUse(`meeting-links-check:${a.userId}`, 10, 600_000)) return NextResponse.json({ error: "Try again in a few minutes" }, { status: 429 });
  const me = await prisma.user.findUnique({ where: { id: a.userId }, select: { email: true } });
  const r = await checkOnline(provider, me?.email ?? null);
  return NextResponse.json({ ...status(), check: r }, { status: r.ok ? 200 : 502 });
}
