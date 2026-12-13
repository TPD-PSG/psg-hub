// The Apps space's pages (13 Dec 2026): a space switched on in Admin › Hub settings with kind "apps" lives at
// /spaces/<slug> like the others. Every page checks, fresh from the database, that the space is an Apps space,
// that this person can see the Apps section, and the usual space rules (company limits). Server only.
import { notFound } from "next/navigation";
import { appsUser, type AppsUser } from "@/lib/appsFeed";
import { canSeeSpace, spaceBySlug, type SpaceTheme } from "@/lib/spaces";

export async function appsSpacePage(slug: string): Promise<{ space: SpaceTheme; user: AppsUser; base: string }> {
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  const space = await spaceBySlug(slug).catch(() => null);
  if (!space || space.kind !== "apps") notFound();
  const user = await appsUser();
  if (!user || !(await canSeeSpace({ id: user.id, role: user.role }, space.id))) notFound();
  return { space, user, base: `/spaces/${space.slug}` };
}
