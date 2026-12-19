"use client";

// Events › Proposals (stage 2.7): the list, and a new proposal started from an open enquiry.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { inputStyle } from "../eventUi";

export type ProposalList = { proposals: { id: number; title: string; clientName: string; eventDate: string | null; version: number; status: string; enquiryId: number | null; updatedAt: string }[]; canEdit: boolean };
type OpenEnquiry = { id: number; name: string; organisation: string | null; line: string; when: string | null };
const muted = { color: "var(--nl-text-muted)" } as const;
export const PROPOSAL_STATUS: Record<string, { label: string; tone: "good" | "warn" | "bad" | undefined }> = { draft: { label: "Draft", tone: undefined }, sent: { label: "Sent", tone: "warn" }, accepted: { label: "Accepted", tone: "good" }, declined: { label: "Declined", tone: undefined }, replaced: { label: "Replaced", tone: undefined } };

export default function ProposalsView({ list, enquiries }: { list: ProposalList; enquiries: OpenEnquiry[] }) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  const [enquiryId, setEnquiryId] = useState(enquiries[0]?.id ?? 0);
  const [error, setError] = useState("");
  async function start() {
    setError("");
    const r = await fetch("/api/event-records/proposals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enquiryId }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setError(j.error ?? "That didn't work"); else router.push(`/events/proposals/${j.id}`);
  }
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <Link href="/events" className="nl-focus text-sm" style={muted}>← Events</Link>
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Proposals</h1>
          <p className="m-0 text-sm" style={muted}>Built from an enquiry, with price options, case studies and the team</p>
        </div>
        {list.canEdit && <div className="ml-auto flex gap-2"><Button kind="outline" href="/events/enquiries">Enquiries</Button><Button icon={Plus} onClick={() => setPicking(true)}>New proposal</Button></div>}
      </div>
      <Panel title="Proposals">
        {list.proposals.length === 0 ? <p className="text-sm m-0" style={muted}>No proposals yet. Start one from an enquiry.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ borderCollapse: "collapse", minWidth: 560 }}>
              <thead><tr className="nl-caps text-left">{["Proposal", "For", "Event date", "Status"].map(h => <th key={h} className="py-1 pr-3 font-normal">{h}</th>)}</tr></thead>
              <tbody>{list.proposals.map(p => (
                <tr key={p.id} style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <td className="py-2 pr-3"><Link href={`/events/proposals/${p.id}`} className="nl-focus font-semibold" style={{ color: "inherit" }}>{p.title}</Link><span className="text-xs" style={muted}>{` · v${p.version}`}</span></td>
                  <td className="py-2 pr-3">{p.clientName}</td>
                  <td className="py-2 pr-3">{p.eventDate ? new Date(`${p.eventDate}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–"}</td>
                  <td className="py-2"><Chip tone={PROPOSAL_STATUS[p.status]?.tone}>{PROPOSAL_STATUS[p.status]?.label ?? p.status}</Chip></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="text-xs m-0 mt-3" style={muted}>Proposals start from an enquiry. When the client accepts and signs, it becomes the quote, then the event, and Finance raises the first fee invoice.</p>
      </Panel>
      {picking && (
        <Modal title="New proposal" onClose={() => setPicking(false)}>
          <div className="nl-scope flex flex-col gap-3">
            {enquiries.length === 0 ? <p className="text-sm m-0">There are no open enquiries. Add one in <Link href="/events/enquiries">Enquiries</Link> first.</p> : (
              <label className="flex flex-col text-xs gap-1">From the enquiry
                <select style={{ ...inputStyle, width: "100%" }} value={enquiryId} onChange={e => setEnquiryId(Number(e.target.value))}>
                  {enquiries.map(e => <option key={e.id} value={e.id}>{`${e.organisation ?? e.name} · ${e.line}${e.when ? ` · ${e.when}` : ""}`}</option>)}
                </select>
              </label>
            )}
            {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
            <div className="flex gap-2 justify-end"><Button kind="outline" onClick={() => setPicking(false)}>Cancel</Button><Button disabled={!enquiries.length} onClick={() => void start()}>Start the proposal</Button></div>
          </div>
        </Modal>
      )}
    </div>
  );
}
