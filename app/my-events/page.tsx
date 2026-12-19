// Events stage 4.2 (mock-up "Client view"): the client's events, in PSG's look. Same client login as TWS builds.
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { serverApi } from "@/lib/serverApi";
import { psgSpaceTokens } from "@/lib/spaceTheme";
import ClientShell from "../my-builds/ClientShell";
import MyEvents, { type MyEventsData } from "./MyEvents";

export const metadata = { title: "Your events · PSG" };

export default async function MyEventsPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const session = await auth();
  if (!session) redirect("/login?callbackUrl=/my-events");
  const e = (await searchParams).e;
  const data = await serverApi<Partial<MyEventsData> & { error?: string }>(`/api/my-events${e && /^\d+$/.test(e) ? `?e=${e}` : ""}`);
  // The client portal's other pages, where they have something there
  const me = await prisma.user.findUnique({ where: { id: Number((session.user as { id?: string }).id) }, select: { clientId: true } });
  const [builds, hires, storage] = me?.clientId ? await Promise.all([prisma.job.count({ where: { clientId: me.clientId } }), prisma.rentalHire.count({ where: { clientId: me.clientId } }), prisma.storageBooking.count({ where: { clientId: me.clientId, status: { notIn: ["pencil", "cancelled"] } } })]) : [0, 0, 0];
  const nav = [...(builds ? [{ href: "/my-builds", label: "Builds" }] : []), ...(hires ? [{ href: "/my-hires", label: "Hires" }] : []), ...(storage ? [{ href: "/my-storage", label: "Storage" }] : []), { href: "/my-events", label: "Events", on: true }];
  return (
    <div style={{ ...psgSpaceTokens(), fontFamily: "var(--tws-font), system-ui, sans-serif" } as React.CSSProperties}>
      <ClientShell brand={null} company={data?.me?.company ?? null} home="/my-events" nav={nav}>
        {data?.me && data.events ? <MyEvents initial={data as MyEventsData} /> : (
          <div className="px-4 sm:px-10 py-10"><div className="max-w-xl p-6" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)" }}>
            <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>Your events</h1>
            <p className="text-sm" style={{ color: "var(--tws-muted)" }}>Your events couldn&apos;t be shown. This page is for client logins: if that&apos;s you, ask your PSG events lead to let you in.</p>
          </div></div>
        )}
      </ClientShell>
    </div>
  );
}
