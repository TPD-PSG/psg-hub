"use client";
import Link from "next/link";

import { useEffect, useState } from "react";
import ExportMenu from "@/components/ExportMenu";
import { exportCrewPDF, exportCrewXLSX } from "@/lib/exports";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { BOOKED_VIA, bookedLabel, payRateFor, type BookedVia } from "@/lib/crewBooking";
import { payAsDayRate } from "@/lib/crewPayRules";
import CrewJobs from "@/components/CrewJobs";
import StaffingCosters from "@/components/StaffingCosters";
import ShowCrewAppPanel from "@/components/ShowCrewAppPanel";
import { F, Modal, Btns, inp, inpStyle, fmt, fmtShortDate, useList, type CrewMember, type TabProps } from "../shared";

export default function CrewTab({ prod, reload }: TabProps) {
  const id = String(prod.id);
  const [allCrew] = useList<CrewMember>("/api/crew");
  const BLANK_CREW = { crewId: "", role: "", startDate: "", endDate: "", dayRate: "", notes: "", bookedVia: "psg" as BookedVia, viaCompany: "" };
  const [showCrewForm, setShowCrewForm] = useState(false);
  const [crewForm, setCrewForm] = useState(BLANK_CREW);
  const [editing, setEditing] = useState<number | null>(null); // the crew-list row being edited
  // Standard pay by position (PSG staff only): fills in the day rate for people booked via PSG
  const [payRates, setPayRates] = useState<{ position: string; dayRate: number }[]>([]);
  // Crew positions are paid by the hour (7 Dec 2026): as a day, the hourly rate × the usual hours; none without
  useEffect(() => { fetch("/api/crew-pay-rates").then(r => (r.ok ? r.json() : null)).then(d => { if (d?.rates) setPayRates((d.rates as (Parameters<typeof payAsDayRate>[0] & { position: string })[]).flatMap(x => { const day = payAsDayRate(x); return day == null ? [] : [{ position: x.position, dayRate: day }]; })); }).catch(() => {}); }, []);
  const roleOf = (f: typeof crewForm) => f.role || allCrew.find(c => String(c.id) === f.crewId)?.discipline || "";
  /** Change the form; via PSG with no day rate typed, the standard pay for the role fills it in */
  const setForm = (patch: Partial<typeof crewForm>) => setCrewForm(f => {
    const next = { ...f, ...patch };
    if (next.bookedVia === "psg" && !f.dayRate && ("role" in patch || "crewId" in patch || "bookedVia" in patch)) {
      const rate = payRateFor(roleOf(next), payRates);
      if (rate != null) next.dayRate = String(rate);
    }
    return next;
  });
  function openEdit(pc: TabProps["prod"]["crew"][number]) {
    setEditing(pc.id);
    setCrewForm({
      crewId: String(pc.crewId), role: pc.role ?? "", startDate: pc.startDate?.slice(0, 10) ?? "", endDate: pc.endDate?.slice(0, 10) ?? "",
      dayRate: pc.dayRate != null ? String(pc.dayRate) : "", notes: pc.notes ?? "", bookedVia: (pc.bookedVia as BookedVia) ?? "psg", viaCompany: pc.viaCompany ?? "",
    });
    setShowCrewForm(true);
  }
  // A line from a staffing coster keeps the coster's days (round 4 audit)
  const fromCoster = editing != null && !!prod.crew.find(c => c.id === editing)?.runDays;
  const closeForm = () => { setShowCrewForm(false); setEditing(null); setCrewForm(BLANK_CREW); };
  // Read the clock once when the tab opens (calling Date.now() during render is impure)
  const [nowMs] = useState(() => Date.now());

  async function saveCrewAssignment(e: React.FormEvent) {
    e.preventDefault();
    const send = (confirmClash: boolean) => fetch(editing ? `/api/production-crew/${editing}` : `/api/productions/${id}/crew`, { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...crewForm, confirmClash }) });
    let r = await send(false);
    let j = await r.json().catch(() => ({}));
    // A clash (they're on something else those days): warn, then let them carry on (resource planning)
    if (r.status === 409 && j.clash) {
      if (!(await confirmDialog(j.error, { confirmLabel: "Book anyway" }))) return;
      r = await send(true); j = await r.json().catch(() => ({}));
    }
    if (!r.ok) { await alertDialog(j.error ?? "That didn't save"); return; }
    closeForm();
    reload();
  }

  async function removeCrewFromProduction(pcId: number, name: string) {
    if (!await confirmDialog(`Remove ${name} from this production?`)) return;
    await fetch(`/api/production-crew/${pcId}`, { method: "DELETE" });
    reload();
  }

  return (
    <>
      <div className="space-y-4">
        {/* Phone apps stage 4: who can see this show in the PSG Hub app */}
        <ShowCrewAppPanel productionId={prod.id} canEdit />
        {/* Staffing costers: cost the crew day by day and get it signed off before booking (3 Dec 2026) */}
        <div className="rounded-lg border p-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <StaffingCosters productionId={prod.id} startDate={prod.startDate ?? null} />
        </div>
        {/* Crew offers: ask people if they're free for a day's work, then book them (they join the list below) */}
        <div className="rounded-lg border p-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <CrewJobs productionId={prod.id} look="hub" charges={false} onChange={reload} />
        </div>
        <div className="flex justify-end gap-2">
          <ExportMenu actions={[
            { label: "Export PDF", onClick: () => exportCrewPDF(prod.name, prod.crew.map((pc) => pc.crew), prod.logoUrl) },
            { label: "Export Excel", onClick: () => void exportCrewXLSX(prod.name, prod.crew.map((pc) => pc.crew)) },
          ]} />
          <button onClick={() => setShowCrewForm(true)} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
            + Add Crew Member
          </button>
        </div>
        {prod.crew.length === 0 ? (
          <p className="text-center py-10" style={{ color: "var(--psg-muted)" }}>No crew assigned to this production yet.</p>
        ) : (
          <div className="rounded-lg border overflow-x-auto" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.03)" }}>
                  <th className="px-4 py-3 text-left font-medium text-white">Name</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Role on This Show</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Dates</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Booked</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Day rate</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Contact</th>
                  <th className="px-4 py-3 text-left font-medium text-white">Insurance</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {prod.crew.map((pc) => {
                  const insExpired = pc.crew.insuranceExpiry && new Date(pc.crew.insuranceExpiry) < new Date();
                  const insExpiringSoon = !insExpired && pc.crew.insuranceExpiry && (new Date(pc.crew.insuranceExpiry).getTime() - nowMs) < 60 * 24 * 60 * 60 * 1000;
                  return (
                    <tr key={pc.id} className="border-t hover:bg-white/5 transition-colors group" style={{ borderColor: "var(--psg-card-border)" }}>
                      <td className="px-4 py-3">
                        <Link href={`/crew?q=${encodeURIComponent(pc.crew.name)}`} className="font-medium text-white hover:underline">{pc.crew.name}</Link>
                        <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{pc.crew.discipline}</p>
                      </td>
                      <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{pc.role || pc.crew.discipline}</td>
                      <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                        {pc.startDate ? fmtShortDate(pc.startDate) : "—"} → {pc.endDate ? fmtShortDate(pc.endDate) : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className="px-2 py-0.5 rounded-full font-medium whitespace-nowrap" style={pc.bookedVia && pc.bookedVia !== "psg" ? { background: "rgba(255,255,255,0.08)", color: "var(--psg-muted)" } : { background: "rgba(59,130,246,0.18)", color: "#93c5fd" }}>{bookedLabel(pc.bookedVia, pc.viaCompany)}</span>
                      </td>
                      <td className="px-4 py-3 text-sm" style={{ color: "var(--psg-muted)" }}>
                        {pc.dayRate ? fmt(pc.dayRate) + "/day" : "—"}
                      </td>
                      <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                        {pc.crew.email && <div>{pc.crew.email}</div>}
                        {pc.crew.phone && <div>{pc.crew.phone}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {pc.crew.insuranceExpiry ? (
                          <span className={`px-2 py-0.5 rounded-full font-medium ${insExpired ? "bg-red-900/60 text-red-300" : insExpiringSoon ? "bg-yellow-900/60 text-yellow-300" : "bg-green-900/40 text-green-400"}`}>
                            {insExpired ? "Expired" : insExpiringSoon ? "Expiring" : "Valid"}
                          </span>
                        ) : <span style={{ color: "var(--psg-muted)" }}>—</span>}
                      </td>
                      <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span className="flex gap-3">
                          <button onClick={() => openEdit(pc)} aria-label={`Edit ${pc.crew.name}'s booking`} className="text-xs text-blue-300 hover:text-blue-200">Edit</button>
                          <button onClick={() => removeCrewFromProduction(pc.id, pc.crew.name)} aria-label={`Remove ${pc.crew.name}`} className="text-xs text-red-400 hover:text-red-300">Remove</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {showCrewForm && (
        <Modal title={editing ? "Edit their booking" : "Add Crew to Production"} onClose={closeForm}>
          <form onSubmit={saveCrewAssignment} className="space-y-3">
            <F label="Crew member *">
              <select required disabled={!!editing} className={inp} style={inpStyle} value={crewForm.crewId} onChange={(e) => setForm({ crewId: e.target.value })}>
                <option value="">— select —</option>
                {allCrew.map((c) => (
                  <option key={c.id} value={c.id}>{c.name} · {c.discipline}</option>
                ))}
              </select>
            </F>
            <F label="Role on this Production">
              <input className={inp} style={inpStyle} value={crewForm.role} onChange={(e) => setForm({ role: e.target.value })} placeholder="Leave blank to use their discipline" />
            </F>
            <F label="How they're booked">
              <select className={inp} style={inpStyle} value={crewForm.bookedVia} onChange={(e) => setForm({ bookedVia: e.target.value as BookedVia })}>
                {(Object.keys(BOOKED_VIA) as BookedVia[]).map(k => <option key={k} value={k}>{BOOKED_VIA[k]}</option>)}
              </select>
            </F>
            {crewForm.bookedVia === "company" && (
              <F label="Company *"><input required className={inp} style={inpStyle} value={crewForm.viaCompany} maxLength={120} onChange={(e) => setForm({ viaCompany: e.target.value })} placeholder="The agency or crewing company" /></F>
            )}
            {fromCoster ? (
              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Their days come from the staffing coster. Change them on the coster.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <F label="Start date"><input type="date" className={inp} style={inpStyle} value={crewForm.startDate} onChange={(e) => setForm({ startDate: e.target.value })} /></F>
                <F label="End date"><input type="date" className={inp} style={inpStyle} value={crewForm.endDate} onChange={(e) => setForm({ endDate: e.target.value })} /></F>
              </div>
            )}
            <F label={crewForm.bookedVia === "psg" ? "Day rate (£), what PSG pays them" : "Day rate (£), for reference"}><input type="number" step="0.01" className={inp} style={inpStyle} value={crewForm.dayRate} onChange={(e) => setForm({ dayRate: e.target.value })} /></F>
            <F label="Notes"><textarea rows={2} className={inp} style={inpStyle} value={crewForm.notes} onChange={(e) => setForm({ notes: e.target.value })} /></F>
            <Btns onCancel={closeForm} label={editing ? "Save" : "Add to production"} />
          </form>
        </Modal>
      )}
    </>
  );
}
