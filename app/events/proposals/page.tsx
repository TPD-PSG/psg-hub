// Events › Proposals (stage 2.7, 19 Dec 2026, mock-up "Proposal builder"): proposals built from enquiries.
import { serverApi } from "@/lib/serverApi";
import { auth } from "@/auth";
import { eventsRoleOf } from "@/lib/eventsCore";
import ProposalsView, { type ProposalList } from "./ProposalsView";
import type { Enquiries } from "../enquiries/EnquiriesView";

export const metadata = { title: "Events proposals · PSG Hub" };

export default async function EventsProposalsPage() {
  const u = (await auth())?.user as { role?: string; permissions?: string | null } | undefined;
  const r = eventsRoleOf(u?.role, u?.permissions ?? null);
  if (!r || r === "crew") return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Proposals are for the events team.</p>;
  const [list, enq] = await Promise.all([serverApi<ProposalList>("/api/event-records/proposals"), serverApi<Enquiries>("/api/event-records/enquiries")]);
  if (!list) return <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Proposals couldn&apos;t load. Refresh to try again.</p>;
  return <div className="nl-scope"><ProposalsView list={list} enquiries={(enq?.enquiries ?? []).filter(e => e.open)} /></div>;
}
