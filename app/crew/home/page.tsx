// Crewing (7 Dec 2026): Crew › Crew home in the main Hub menu goes to the crewing home in the
// PSG Rentals & Crew space (its Crew page). Without that space switched on, to the crew bookings.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { canSeeSpace } from "@/lib/spaces";

export const dynamic = "force-dynamic";

export default async function CrewHome() {
  const session = await auth();
  const user = session?.user as { id?: string; role?: string } | undefined;
  if (!user?.id) redirect("/login");
  const space = await prisma.entity.findFirst({ where: { hasSpace: true, archived: false, spaceKind: "rentals", slug: { not: null } }, select: { id: true, slug: true }, orderBy: { sortOrder: "asc" } });
  if (space?.slug && (await canSeeSpace({ id: Number(user.id), role: user.role ?? "member" }, space.id))) redirect(`/spaces/${space.slug}/crew`);
  redirect("/crew/bookings");
}
