// Tell the admins when someone raises a help desk ticket or adds a roadmap idea (8 Dec 2026, Toby:
// "a teams notification whenever anyone puts anything in the helpdesk or adds an idea to the
// roadmap"). Teams is on by default for both kinds; each admin can change it in My notifications.
// The person who raised it isn't told about their own.
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";

const admins = async (except: number) =>
  (await prisma.user.findMany({ where: { role: "admin", deactivatedAt: null, id: { not: except } }, select: { id: true } })).map(u => u.id);

const short = (s: string | null | undefined, n = 300) => (s && s.trim() ? (s.trim().length > n ? `${s.trim().slice(0, n - 1)}…` : s.trim()) : null);

export async function alertNewTicket(t: { id: number; title: string; description: string | null; category: string; priority: string; createdByUserId: number | null; createdByUser: { name: string | null } | null }) {
  try {
    const who = t.createdByUser?.name ?? "Someone";
    await notify(await admins(t.createdByUserId ?? 0), {
      kind: "ticket_new", title: `Help desk #${t.id} from ${who}: ${t.title}`,
      body: [`${t.category}, ${t.priority} priority`, short(t.description)].filter(Boolean).join("\n"), link: "/helpdesk",
    });
  } catch (e) { console.error("[admin alerts] ticket", e instanceof Error ? e.message : e); }
}

export async function alertNewIdea(i: { id: number; title: string; body: string | null; createdByUserId: number | null; createdByUser: { name: string | null } | null; entity: { name: string; shortName: string | null } | null }) {
  try {
    const who = i.createdByUser?.name ?? "Someone";
    const where = i.entity ? ` (${i.entity.shortName ?? i.entity.name})` : "";
    await notify(await admins(i.createdByUserId ?? 0), { kind: "idea_new", title: `New roadmap idea from ${who}${where}: ${i.title}`, body: short(i.body), link: "/roadmap" });
  } catch (e) { console.error("[admin alerts] idea", e instanceof Error ? e.message : e); }
}
