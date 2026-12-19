// Events › Proposals › one proposal (stage 2.7, mock-up "Proposal builder").
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import Builder, { type Proposal } from "./Builder";

export const metadata = { title: "Proposal · PSG Hub" };

export default async function ProposalPage({ params }: { params: Promise<{ pid: string }> }) {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Proposals are for the events team.</p>;
  const p = await serverApi<Proposal>(`/api/event-records/proposals/${Number((await params).pid) || 0}`);
  if (!p) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>That proposal couldn&apos;t load.</p>;
  return <div className="nl-scope"><Builder initial={p} /></div>;
}
