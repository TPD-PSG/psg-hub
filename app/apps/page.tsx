// /apps (13 Dec 2026): PSG Apps is its own space, switched on in Admin › Hub settings (a company → Space → kind
// Apps). This takes you to it; with none switched on, admins are told how and everyone else goes home.
// Only for those who can see the Apps section (checked fresh from the database).
import { redirect } from "next/navigation";
import { appsViewer } from "@/lib/appsFeed";
import { spacesFor } from "@/lib/spaces";
import { auth } from "@/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "PSG Apps · PSG Hub" };

export default async function AppsPage() {
  const viewer = await appsViewer();
  if (!viewer) redirect("/");
  const role = ((await auth())?.user as { role?: string } | undefined)?.role ?? "member";
  const space = (await spacesFor({ id: viewer.userId, role })).find(s => s.kind === "apps");
  if (space) redirect(`/spaces/${space.slug}`);
  if (role !== "admin") redirect("/");
  return (
    <div className="max-w-2xl mx-auto rounded-xl border px-5 py-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <h1 className="text-xl font-bold text-white m-0">PSG Apps</h1>
      <p className="text-sm mt-2 mb-0" style={{ color: "var(--psg-muted)" }}>Switch on an Apps space in Admin → Hub settings (pick a company → Space → kind Apps).</p>
    </div>
  );
}
