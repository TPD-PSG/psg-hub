// My notifications → Settings (1 Dec 2026): for each kind of notification you can get, whether it
// shows in the Hub, comes by email, WhatsApp or Teams. PUT { kind, hub, email, whatsapp, teams? } saves one.
// PATCH { showReportsAll } chooses show reports for every show they can see, or only their teams' (6 Dec 2026).
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { NOTIFY_KINDS, isNotifyKind } from "@/lib/notifyKinds";
import { choicesFor, notifyDefaults, setChoice } from "@/lib/notifyPrefs";
import { mailConfigured } from "@/lib/mail";
import { whatsappConfigured } from "@/lib/whatsapp";
import { teamsConfigured } from "@/lib/teams";
import { kindsFor } from "@/lib/notifyAccess";
import { parsePerms } from "@/lib/permissions";

async function me() {
  const u = (await auth())?.user as { id?: string; role?: string } | undefined;
  return u?.id ? { id: Number(u.id), role: u.role ?? "member" } : null;
}

const allShows = (role: string, permissions: string | null) => role === "admin" || (role === "member" && !!parsePerms(permissions).allProductions);

async function view(u: { id: number; role: string }) {
  // Only the kinds for parts of the Hub this person can open
  const kinds = await kindsFor(u.id, NOTIFY_KINDS);
  const [defaults, user, saved] = await Promise.all([
    notifyDefaults(),
    prisma.user.findUnique({ where: { id: u.id }, select: { mobile: true, whatsappOptIn: true, teamsConversationId: true, showReportsAll: true, permissions: true } }),
    prisma.notificationPref.findMany({ where: { userId: u.id }, select: { kind: true } }),
  ]);
  const choices = await choicesFor([u.id], kinds.map(k => k.key), defaults);
  const chosen = new Set(saved.map(s => s.kind));
  return {
    kinds: kinds.map(k => ({ key: k.key, label: k.label, area: k.area, locked: defaults[k.key].locked, chosen: chosen.has(k.key), ...choices.get(`${u.id}|${k.key}`)! })),
    email: mailConfigured(), whatsapp: whatsappConfigured(), teams: teamsConfigured(), teamsLinked: !!user?.teamsConversationId,
    mobile: user?.mobile ?? null, whatsappOptIn: user?.whatsappOptIn ?? false,
    // Only someone who can open every show has a choice to make (everyone else's "all" is their teams)
    canAllShows: allShows(u.role, user?.permissions ?? null), showReportsAll: user?.showReportsAll ?? false,
  };
}

export async function GET() {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await view(u));
}

export async function PUT(req: Request) {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const def = NOTIFY_KINDS.find(k => k.key === b.kind);
  if (!isNotifyKind(b.kind) || !def || !(await kindsFor(u.id, [def])).length) return NextResponse.json({ error: "Unknown notification" }, { status: 400 });
  if (![b.hub, b.email, b.whatsapp].every(v => typeof v === "boolean")) return NextResponse.json({ error: "Choose on or off for each" }, { status: 400 });
  if (b.teams !== undefined && typeof b.teams !== "boolean") return NextResponse.json({ error: "Choose on or off for each" }, { status: 400 });
  const current = (await choicesFor([u.id], [b.kind])).get(`${u.id}|${b.kind}`)!;
  await setChoice(u.id, b.kind, { hub: b.hub, email: b.email, whatsapp: b.whatsapp, teams: b.teams ?? current.teams });
  return NextResponse.json(await view(u));
}

export async function PATCH(req: Request) {
  const u = await me();
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  if (typeof b.showReportsAll !== "boolean") return NextResponse.json({ error: "Choose your shows or all shows" }, { status: 400 });
  const user = await prisma.user.findUnique({ where: { id: u.id }, select: { permissions: true } });
  if (b.showReportsAll && !allShows(u.role, user?.permissions ?? null)) return NextResponse.json({ error: "You can only get show reports for your own shows" }, { status: 403 });
  await prisma.user.update({ where: { id: u.id }, data: { showReportsAll: b.showReportsAll } });
  return NextResponse.json(await view(u));
}
