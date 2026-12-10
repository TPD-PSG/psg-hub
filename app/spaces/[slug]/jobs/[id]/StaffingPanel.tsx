"use client";

// A build's Staffing (TWS stage rework step 2): for each department a head and its staff, picked
// from the workshop's staff profiles (searchable, or add someone new). Each person is Contacted,
// Pencil or Booked, with their days and the pieces they're on. The readout compares days assigned
// with the labour days on the quote, per department. The stage can be marked complete once
// everyone is booked.
import { useCallback, useEffect, useMemo, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { BOOKING, bookingDays, type Booking } from "@/lib/staffing";
import { weekLabel } from "@/lib/twsOfferCore";
import StaffForm, { type StaffProfileRow } from "@/components/staff/StaffForm";
import InviteLink from "@/components/staff/InviteLink";
import { card, h2, muted, input, label as lbl } from "@/lib/twsUi";
import { londonToday } from "@/lib/today";

type Profile = { id: number; name: string; email: string | null; phone: string | null; photoUrl: string | null; experience: string | null; primaryDiscipline: string | null; archived: boolean };
type BookingRow = { id: number; department: string; head: boolean; status: Booking; days: number | null; startDate: string | null; endDate: string | null; pieces: number[]; notes: string | null; profile: Profile;
  offeredAt?: string | null; payBasis?: "day" | "week"; po?: string | null;
  weeks?: { monday: string; days: number; status: "offered" | "accepted" | "declined"; workedDays?: number | null; invoiceId?: number | null }[] };
type Data = {
  departments: { key: string; label: string; head: string; staff: string }[];
  bookings: BookingRow[];
  summary: { department: string; label: string; quoted: number; assigned: number; remaining: number; over: number }[];
  parts: { id: number; label: string }[];
  completeBlock: string | null;
};
const TONE: Record<Booking, React.CSSProperties> = {
  contacted: { background: "var(--tws-tint)", color: "var(--tws-ink)" },
  pencil: { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" },
  booked: { background: "var(--tws-accent-light)", color: "var(--tws-ink)" },
};
const n1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function StaffingPanel({ jobId, slug, onChange }: { jobId: number; slug: string; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [people, setPeople] = useState<{ canSeeRates: boolean; profiles: StaffProfileRow[] } | null>(null);
  const [adding, setAdding] = useState<{ department: string; head: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [newPerson, setNewPerson] = useState(false);
  const [invite, setInvite] = useState<{ name: string; link: string; emailed: boolean } | null>(null);
  const [pieceFor, setPieceFor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { const r = await fetch(`/api/jobs/${jobId}/staffing`); if (r.ok) setData(await r.json()); }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the build's staffing once the panel shows
  useEffect(() => { load(); }, [load]);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    let r: Response;
    // A dropped connection clears busy and says so, rather than leaving the buttons stuck.
    try { r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); return false; }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(d.error ?? "That didn't work"); return false; }
    setData(d); onChange?.();
    return true;
  }
  async function openAdd(department: string, head: boolean) {
    setAdding({ department, head }); setQ(""); setNewPerson(false);
    if (!people) { const r = await fetch(`/api/spaces/${slug}/staff`); if (r.ok) setPeople(await r.json()); }
  }
  const add = async (profileId: number) => { if (adding && (await call(`/api/jobs/${jobId}/staffing`, "POST", { profileId, department: adding.department, head: adding.head }))) setAdding(null); };
  const sendOffer = async (b: BookingRow) => {
    if (!(await confirmDialog(`Send ${b.profile.name} this booking as an offer in the crew app? They can accept each week separately.${b.profile.email ? "" : " They need an email first."}`, { confirmLabel: "Send offer" }))) return;
    if (await call(`/api/build-staff/${b.id}/offer`, "POST")) await alertDialog(`Offer sent. ${b.profile.name} sees it in the crew app (they sign in with their Hub login; if they haven't got one yet, invite them from Staff).`);
  };
  const patch = (b: BookingRow, body: Record<string, unknown>) => call(`/api/build-staff/${b.id}`, "PATCH", body);
  const remove = async (b: BookingRow) => { if (await confirmDialog(`Take ${b.profile.name} off this build's ${data?.departments.find(d => d.key === b.department)?.label ?? ""}?`, { confirmLabel: "Take off" })) await call(`/api/build-staff/${b.id}`, "DELETE"); };

  const choices = useMemo(() => {
    if (!people || !adding) return [];
    const t = q.trim().toLowerCase();
    const on = new Set(data?.bookings.filter(b => b.department === adding.department).map(b => b.profile.id));
    const fits = (p: StaffProfileRow) => [p.primaryDiscipline, p.secondaryDiscipline, p.tertiaryDiscipline].indexOf(adding.department);
    return people.profiles.filter(p => !p.archived && !on.has(p.id) && (!t || p.name.toLowerCase().includes(t)))
      .sort((a, b) => ((fits(a) < 0 ? 9 : fits(a)) - (fits(b) < 0 ? 9 : fits(b))) || a.name.localeCompare(b.name)).slice(0, 30);
  }, [people, adding, q, data]);

  if (!data) return <section style={card} aria-label="Staffing"><h2 style={h2}>Staffing</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const booked = data.bookings.filter(b => b.status === "booked").length;
  const th: React.CSSProperties = { textAlign: "left", fontSize: 12, color: "var(--tws-muted)", padding: "6px 8px", borderBottom: "2px solid var(--tws-line)" };
  const td: React.CSSProperties = { padding: "6px 8px", borderBottom: "1px solid var(--tws-line)", fontSize: 14 };

  const row = (b: BookingRow, role: string) => (
    <li key={b.id} className="flex flex-col gap-1.5 py-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
      <div className="flex gap-3 items-center flex-wrap">
        {b.profile.photoUrl
          // eslint-disable-next-line @next/next/no-img-element -- a private photo served by the Hub
          ? <img src={b.profile.photoUrl} alt="" width={32} height={32} style={{ width: 32, height: 32, objectFit: "cover" }} />
          : <span aria-hidden="true" className="flex items-center justify-center text-xs font-bold" style={{ width: 32, height: 32, background: "var(--tws-tint)" }}>{b.profile.name.split(/\s+/).map(w => w[0]).slice(0, 2).join("")}</span>}
        <span className="flex flex-col min-w-0 flex-1"><span className="font-semibold">{b.profile.name}</span><span className="text-xs" style={muted}>{role}{b.profile.phone ? ` · ${b.profile.phone}` : ""}</span></span>
        <label className="sr-only" htmlFor={`bs-st-${b.id}`}>Booking for {b.profile.name}</label>
        <select id={`bs-st-${b.id}`} disabled={busy} value={b.status} onChange={e => patch(b, { status: e.target.value })} className="text-xs font-bold px-2 py-1" style={{ ...TONE[b.status], border: "1px solid var(--tws-line)" }}>
          {Object.entries(BOOKING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="text-xs flex items-center gap-1" style={muted}>Days
          <input key={`d${b.id}-${b.days}`} aria-label={`Days for ${b.profile.name}`} inputMode="decimal" defaultValue={b.days ?? ""} placeholder={b.startDate && b.endDate ? String(bookingDays(b)) : ""}
            title="Blank uses the workshop days between their dates (Monday to Friday, no bank holidays)" style={{ ...input, width: 64, padding: "4px 6px" }}
            onBlur={e => { const v = e.target.value.trim(); if (v !== (b.days == null ? "" : String(b.days))) patch(b, { days: v }); }} /></label>
        <span className="flex gap-3 text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }}>
          <button type="button" onClick={() => setPieceFor(pieceFor === b.id ? null : b.id)} aria-expanded={pieceFor === b.id}>Pieces ({b.pieces.length})</button>
          {!b.head && <button type="button" disabled={busy} onClick={() => patch(b, { head: true })}>Make head</button>}
          <button type="button" disabled={busy} onClick={() => sendOffer(b)} title="To their crew app, to accept week by week">{b.offeredAt ? "Send offer again" : "Send offer"}</button>
          <button type="button" disabled={busy} onClick={() => remove(b)}>Take off</button>
        </span>
      </div>
      {(b.weeks?.length ?? 0) > 0 && (
        <span className="text-xs flex flex-wrap gap-x-3" style={muted} aria-label={`Offer weeks for ${b.profile.name}`}>Offer: {b.weeks!.map(w => (
          <span key={w.monday} style={{ color: w.status === "declined" ? "var(--tws-bad-ink)" : w.status === "accepted" ? "var(--tws-ink)" : undefined, fontWeight: w.status === "accepted" ? 600 : undefined }}>
            {weekLabel(w.monday.slice(0, 10))} ({w.days}d): {w.status === "offered" ? "waiting" : w.status === "accepted" ? "yes" : "can't, unfilled"}</span>))}</span>
      )}
      {b.weeks?.some(w => w.status === "accepted") && (
        <div className="flex flex-col gap-1 text-xs p-2" style={{ border: "1px solid var(--tws-line)" }} aria-label={`Pay and days worked for ${b.profile.name}`}>
          <div className="flex flex-wrap gap-3 items-center">
            <label className="flex items-center gap-1" style={muted}>Paid by
              <select disabled={busy} value={b.payBasis ?? "day"} onChange={e => call(`/api/build-staff/${b.id}/pay`, "PUT", { basis: e.target.value })} className="text-xs px-1 py-0.5" style={{ border: "1px solid var(--tws-line)" }}>
                <option value="day">Day rate × days worked</option><option value="week">Week rate per full week</option>
              </select></label>
            <span style={muted}>{b.po ? `TWS PO ${b.po}` : "No TWS PO yet (it's raised from the weeks they accept, if they have a rate)"}</span>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 items-center">
            <span style={muted}>Days worked:</span>
            {b.weeks.filter(w => w.status === "accepted").map(w => {
              const m = w.monday.slice(0, 10), started = m <= londonToday();
              return (
                <span key={m} className="flex items-center gap-1">{weekLabel(m)}{" "}
                  {w.invoiceId ? <strong>{w.workedDays}d, invoiced</strong> : !started ? <span style={muted}>not started</span> : (
                    <input key={`${m}-${w.workedDays}`} aria-label={`Days ${b.profile.name} worked ${weekLabel(m)}`} inputMode="decimal" defaultValue={w.workedDays ?? ""} placeholder={String(w.days)} title="The build lead or a workshop manager confirms the days worked, so they can invoice them"
                      style={{ ...input, width: 52, padding: "2px 4px", fontSize: 12 }}
                      onBlur={e => { const v = e.target.value.trim(); if (v !== "" && v !== String(w.workedDays ?? "")) call(`/api/build-staff/${b.id}/weeks`, "PUT", { monday: m, days: v }); }} />
                  )}
                  {!w.invoiceId && w.workedDays != null && <span style={{ color: "var(--tws-ink)" }}>confirmed</span>}
                </span>
              );
            })}
          </div>
        </div>
      )}
      {b.pieces.length > 0 && pieceFor !== b.id && <span className="text-xs" style={muted}>On: {b.pieces.map(id => data.parts.find(p => p.id === id)?.label).filter(Boolean).join(", ")}</span>}
      {pieceFor === b.id && (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm p-2" style={{ border: "1px solid var(--tws-line)", margin: 0 }}>
          <legend className="text-xs px-1" style={muted}>Pieces {b.profile.name} is on</legend>
          {data.parts.length === 0 ? <span className="text-xs" style={muted}>The build has no pieces yet (they come from the quote&apos;s items).</span>
            : data.parts.map(p => (
              <label key={p.id} className="flex gap-1.5 items-center"><input type="checkbox" disabled={busy} checked={b.pieces.includes(p.id)}
                onChange={e => patch(b, { pieces: e.target.checked ? [...b.pieces, p.id] : b.pieces.filter(x => x !== p.id) })} />{p.label}</label>
            ))}
        </fieldset>
      )}
    </li>
  );

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Staffing">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Staffing</h2>
        <span className="text-sm font-semibold" style={{ color: data.completeBlock ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{data.bookings.length ? `${booked} of ${data.bookings.length} booked` : "Nobody on the build yet"}{!data.completeBlock ? " · everyone's booked" : ""}</span>
      </div>

      <div className="overflow-x-auto" aria-label="Days quoted and assigned">
        <table className="w-full" style={{ borderCollapse: "collapse" }}>
          <thead><tr>{["Department", "Quoted days", "Assigned days", ""].map((h, i) => <th key={i} style={{ ...th, textAlign: i ? "right" : "left" }}>{h}</th>)}</tr></thead>
          <tbody>{data.summary.map(s => (
            <tr key={s.department}>
              <td style={{ ...td, fontWeight: 600 }}>{s.label}</td>
              <td style={{ ...td, textAlign: "right" }}>{s.quoted ? n1(s.quoted) : "—"}</td>
              <td style={{ ...td, textAlign: "right" }}>{s.assigned ? n1(s.assigned) : "—"}</td>
              <td style={{ ...td, textAlign: "right", fontWeight: 700, color: s.over ? "var(--tws-bad-ink)" : "var(--tws-ink)" }}>{s.over ? `${n1(s.over)} over` : s.remaining ? `${n1(s.remaining)} left` : s.quoted ? "✓ On quote" : ""}</td>
            </tr>))}</tbody>
        </table>
        <p className="text-xs mt-1" style={muted}>Quoted days come from the labour on the quote&apos;s items (8 hours a day).</p>
      </div>

      {invite && <InviteLink name={invite.name} invite={invite} onClose={() => setInvite(null)} />}

      {data.departments.map(d => {
        const heads = data.bookings.filter(b => b.department === d.key && b.head), staff = data.bookings.filter(b => b.department === d.key && !b.head);
        const isAdding = adding?.department === d.key;
        return (
          <div key={d.key} className="flex flex-col gap-1">
            <h3 className="m-0 text-sm font-extrabold uppercase" style={{ letterSpacing: "0.12em" }}>{d.label}</h3>
            <ul className="m-0 p-0 list-none">{heads.map(b => row(b, d.head))}{staff.map(b => row(b, d.staff.replace(/s$/, "")))}</ul>
            {!isAdding && (
              <span className="flex gap-4 text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>
                {!heads.length && <button type="button" onClick={() => openAdd(d.key, true)}>+ {d.head}</button>}
                <button type="button" onClick={() => openAdd(d.key, false)}>+ Add to {d.staff.toLowerCase()}</button>
              </span>
            )}
            {isAdding && (
              <div className="flex flex-col gap-2 p-3" style={{ border: "2px solid var(--tws-char)" }}>
                {newPerson ? (
                  <StaffForm slug={slug} canSeeRates={people?.canSeeRates ?? false} onCancel={() => setNewPerson(false)}
                    onSaved={async (p, inv) => { setPeople(pp => pp && { ...pp, profiles: [...pp.profiles, p] }); if (inv) setInvite({ name: p.name, ...inv }); setNewPerson(false); await add(p.id); }} />
                ) : (
                  <>
                    <label style={lbl} htmlFor={`pick-${d.key}`}>{adding.head ? d.head : `Add to ${d.staff.toLowerCase()}`}: search staff</label>
                    <input id={`pick-${d.key}`} autoFocus style={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Type a name" />
                    {!people ? <span className="text-sm" style={muted}>Loading staff…</span> : (
                      <ul className="m-0 p-0 list-none flex flex-col max-h-64 overflow-y-auto" role="listbox" aria-label="Staff">
                        {choices.length === 0 && <li className="text-sm py-1" style={muted}>Nobody matches.</li>}
                        {choices.map(p => (
                          <li key={p.id}><button type="button" role="option" aria-selected={false} disabled={busy} onClick={() => add(p.id)} className="w-full text-left py-1.5 px-1 text-sm hover:underline">
                            <strong>{p.name}</strong> <span style={muted}>{[p.primaryDiscipline && d.key === p.primaryDiscipline ? "main discipline" : null, p.login === "no_email" ? "no email" : null].filter(Boolean).join(" · ")}</span>
                          </button></li>
                        ))}
                      </ul>
                    )}
                    <span className="flex gap-4 text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>
                      <button type="button" onClick={() => setNewPerson(true)}>+ Someone new</button>
                      <button type="button" onClick={() => setAdding(null)}>Cancel</button>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
