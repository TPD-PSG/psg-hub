// Freelancer logins (27 Nov 2026): inside a company space, freelancers work from "My work" (their
// own parts). The build-wide pages (home, board, jobs, planner, quotes, storage…) are for staff:
// anyone else opening one is sent to My work.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { canUseSpaceMaterials } from "@/lib/permissions";

export const isStaffRole = (role: string | undefined) => role === "admin" || role === "member";

/** { materials: true }: a Materials & kit page, open to freelancers with that tick too (15 Dec 2026). */
export async function staffPageOrMyWork(slug: string, opts: { materials?: boolean } = {}) {
  const session = await auth();
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const role = u?.role;
  if (opts.materials && canUseSpaceMaterials(role, u?.permissions)) return;
  if (session?.user && !isStaffRole(role) && /^[a-z0-9-]{2,30}$/.test(slug)) redirect(`/spaces/${slug}/my-work`);
}
