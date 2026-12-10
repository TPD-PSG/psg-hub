// Storage, stage 4 (9 Dec 2026): telling a client's logins about their storage (in the Hub, and by
// email or WhatsApp as each has chosen).
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/clientPortal";

export async function tellClientUsers(clientId: number, title: string, body: string) {
  const users = await prisma.user.findMany({ where: { clientId, role: "client", deactivatedAt: null }, select: { id: true } });
  await notify(users.map(u => u.id), { title, body, link: "/my-storage" });
}
