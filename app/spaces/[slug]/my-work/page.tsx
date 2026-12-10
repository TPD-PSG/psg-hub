// My work (freelancer logins, 27 Nov 2026): the signed-in person's build parts in this space.
// Someone who isn't on this space's team (often a phone signed in as another account after scanning a
// label) is told who they're signed in as, rather than shown a bare 404 (10 Dec 2026).
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { serverApi } from "@/lib/serverApi";
import { spaceBySlug } from "@/lib/spaces";
import MyWork, { type MyWorkPageData } from "./MyWork";
import SignOutButton from "./SignOutButton";

export default async function MyWorkPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) notFound();
  const data = await serverApi<MyWorkPageData & { error?: string }>(`/api/spaces/${slug}/my-work`);
  if (data && "space" in data) return <MyWork initial={data} />;
  const [space, session] = await Promise.all([spaceBySlug(slug), auth()]);
  if (!space || !session?.user) notFound();
  const u = session.user as { name?: string | null; email?: string | null };
  return (
    <main className="px-4 sm:px-10 py-10 max-w-xl flex flex-col gap-3">
      <h1 style={{ margin: 0, fontSize: 26, lineHeight: "32px", fontWeight: 800 }}>You can&apos;t see {space.name}&apos;s builds</h1>
      <p className="text-sm" style={{ color: "var(--psg-muted)" }}>
        You&apos;re signed in as <strong>{u.name || u.email || "another account"}</strong>{u.name && u.email ? ` (${u.email})` : ""}, which isn&apos;t on {space.name}&apos;s team.
        If you scanned a label on a phone, the phone may be signed in as a different account: sign out and sign in as yourself, then scan again.
      </p>
      <div className="flex gap-4 text-sm font-semibold"><SignOutButton /><Link href="/" style={{ color: "var(--psg-accent, #4f7cff)" }}>Hub home</Link></div>
    </main>
  );
}
