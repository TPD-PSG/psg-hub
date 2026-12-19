// Server side of the production page: loads the production (same access rules as the API)
// and sends it with the page, so it appears straight away instead of after a "Loading…" flash.
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { loadProductionForViewer } from "@/lib/productionData";
import ProductionView from "./ProductionView";
import type { Production } from "./shared";
import { auth } from "@/auth";
import { newLookFor } from "@/lib/newLook";
import { myShowIds, noteViewed } from "@/lib/myShows";
import { canUseEvents } from "@/lib/eventsCore";
import LinkedEventBanner from "./LinkedEventBanner";

export default async function ProductionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Events (19 Dec 2026): an event's production lives in Events until "Production managed by PSG" is ticked
  const ev = Number.isInteger(Number(id)) ? await prisma.production.findUnique({ where: { id: Number(id) }, select: { eventOnly: true, eventRecord: { select: { id: true, pmOnAt: true, createdById: true } } } }) : null;
  if (ev?.eventOnly && ev.eventRecord) redirect(`/events/${ev.eventRecord.id}`);
  const result = await loadProductionForViewer(id);
  if (result.status === 404 || result.status === 400) notFound();
  if (result.status !== 200) {
    return (
      <div className="py-20 text-center" style={{ color: "var(--psg-muted)" }}>
        You don&apos;t have access to this production. Ask an admin to add you to its team.
      </div>
    );
  }
  // Same JSON shape the API returns (dates as strings), so the client code is unchanged
  const initialProd = JSON.parse(JSON.stringify(result.data)) as Production;
  const session = await auth();
  const me = Number((session?.user as { id?: string } | undefined)?.id);
  const newLook = await newLookFor(me).catch(() => false);
  // Home tidy-ups (14 Dec 2026): it goes on their recently viewed list; is it pinned to their Home?
  await noteViewed(me, initialProd.id).catch(() => null);
  const starred = (await myShowIds(me).catch(() => ({ starred: [] as number[] }))).starred.includes(initialProd.id);
  const view = <ProductionView key={id} id={id} initialProd={initialProd} newLook={newLook} starred={starred} />;
  if (!ev?.eventRecord) return view;
  // A production that is also an event (stage 1.2): the "Linked to an event" box above it
  const u = session?.user as { role?: string; permissions?: string | null } | undefined;
  const by = ev.eventRecord.createdById ? await prisma.user.findUnique({ where: { id: ev.eventRecord.createdById }, select: { name: true } }) : null;
  return (
    <>
      <LinkedEventBanner eventId={ev.eventRecord.id} setUpBy={by?.name ?? null} pmOnAt={ev.eventRecord.pmOnAt} canOpen={canUseEvents(u?.role, u?.permissions ?? null)} />
      {view}
    </>
  );
}
