"use client";

// Crew booking part 2 (5 Dec 2026), on a signed-off staffing coster: say how each row is booked and
// move it across into crewing. Via PSG makes one crew job for the row's whole run of days, offered
// to the row's person (or a shortlist from the crew list when no one's named), paid the standard
// day rate for the position. Via a company or direct puts them on the production's crew list by
// name, tagged, with no offer and no PSG pay. Contingency rows never move. Names typed on the
// coster are added to the crew list first (with an email or phone).
// Part 4: if the coster changes after people are moved across, once it's signed off again the panel
// lists what changed (new days, someone else, taken off) to send: updated days to the crew, or
// releases. Pay, charge and margin for each row show underneath, for PSG staff only.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { runLabel, runLines, daysWord, type RunDay } from "@/lib/crewRun";

type Moved = { kind: "job"; jobId: number; payRate: number | null; booked: string[]; asked: number; available: number } | { kind: "crew"; bookedVia: string; viaCompany: string | null; name: string };
type Row = { rowId: string; department: string; position: string; crewId: number | null; name: string | null; onCrewList: boolean; hasContact: boolean; run: RunDay[]; days: number; standardPay: number | null; moved: Moved | null;
  rate: number | null; charge: number | null; payRate: number | null; pay: number | null; margin: number | null; payFrom: "booked" | "none" | "standard" | null; change: string | null; changeLabel: string | null; wasRun: RunDay[] | null };
type Gone = { rowId: string; position: string; name: string | null; run: RunDay[]; changeLabel: string; moved: Moved };
type Totals = { charge: number; pay: number; chargeWithPay: number; margin: number; noPay: number };
type Choice = { via: "" | "psg" | "company" | "direct"; payRate: string; viaCompany: string; email: string; phone: string; crewIds: number[] };
type CrewPick = { id: number; name: string; discipline: string; email: string | null };
type Done = { rowId: string; position: string; kind: "job" | "crew"; asked: number; emailed: number; links: { name: string; link: string; emailed: string | null }[] };

const card: React.CSSProperties = { backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)", borderRadius: 8 };
const muted: React.CSSProperties = { color: "var(--psg-muted)" };
const field: React.CSSProperties = { backgroundColor: "var(--psg-dark-bg)", border: "1px solid var(--psg-card-border)", color: "#fff", borderRadius: 4, padding: "6px 8px", fontSize: 13, width: "100%" };
const btn: React.CSSProperties = { backgroundColor: "var(--psg-blue)", color: "#fff", borderRadius: 6, padding: "8px 14px", fontSize: 13, fontWeight: 600 };
const link: React.CSSProperties = { color: "#93c5fd", fontSize: 12, fontWeight: 600 };
const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const VIA_LABEL: Record<string, string> = { psg: "Via PSG", company: "Via a company", direct: "Direct with the producer" };

export default function CosterCrewing({ costerId, productionId, status }: { costerId: number; productionId: number; status: string }) {
  const U = `/api/costers/${costerId}/crewing`;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [choice, setChoice] = useState<Record<string, Choice>>({});
  const [shared, setShared] = useState({ callTime: "", location: "", notes: "" });
  const [crew, setCrew] = useState<CrewPick[] | null>(null);
  const [picking, setPicking] = useState<string | null>(null); // row id
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done[] | null>(null);
  const [gone, setGone] = useState<Gone[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [skip, setSkip] = useState<Set<string>>(new Set()); // changes unticked, not to send yet
  const [sent, setSent] = useState<string | null>(null);
  const take = (j: { rows: Row[]; gone: Gone[]; totals: Totals }) => { setRows(j.rows); setGone(j.gone); setTotals(j.totals); };

  const load = useCallback(async () => {
    const r = await fetch(U);
    if (r.ok) take(await r.json());
  }, [U]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the rows once the panel shows
  useEffect(() => { load(); }, [load]);

  const blank = (r: Row): Choice => ({ via: "", payRate: r.standardPay == null ? "" : String(r.standardPay), viaCompany: "", email: "", phone: "", crewIds: [] });
  const ch = (r: Row) => choice[r.rowId] ?? blank(r);
  const set = (r: Row, patch: Partial<Choice>) => setChoice(c => ({ ...c, [r.rowId]: { ...(c[r.rowId] ?? blank(r)), ...patch } }));
  const open = (rows ?? []).filter(r => !r.moved);
  const chosen = open.filter(r => ch(r).via);
  const allPsg = () => setChoice(c => Object.fromEntries([...Object.entries(c), ...open.filter(r => !c[r.rowId]?.via).map(r => [r.rowId, { ...(c[r.rowId] ?? blank(r)), via: "psg" as const }])]));

  async function openPicker(r: Row) {
    setPicking(p => (p === r.rowId ? null : r.rowId)); setQ("");
    if (!crew) { const res = await fetch("/api/crew"); setCrew(res.ok ? await res.json() : []); }
  }
  const pickRow = rows?.find(r => r.rowId === picking);
  const choices = useMemo(() => {
    if (!pickRow) return [];
    const t = q.trim().toLowerCase(), pos = pickRow.position.toLowerCase();
    const list = (crew ?? []).filter(c => !t || c.name.toLowerCase().includes(t) || c.discipline.toLowerCase().includes(t));
    // People whose discipline matches the position first
    return list.sort((a, b) => Number(b.discipline.toLowerCase() === pos) - Number(a.discipline.toLowerCase() === pos)).slice(0, 60);
  }, [crew, q, pickRow]);

  async function move() {
    if (!chosen.length) return;
    setBusy(true);
    const moves = chosen.map(r => {
      const c = ch(r);
      return { rowId: r.rowId, via: c.via, payRate: c.via === "psg" ? c.payRate : undefined, viaCompany: c.via === "company" ? c.viaCompany : undefined, crewIds: c.crewIds,
        newCrew: !r.crewId && r.name ? { email: c.email, phone: c.phone } : undefined, callTime: shared.callTime || undefined, location: shared.location, notes: shared.notes };
    });
    // finally: the busy flag always resets, even if the network drops
    let res: Response;
    try { res = await fetch(U, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ moves }) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
    finally { setBusy(false); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return; }
    take(j); setChoice({}); setPicking(null); setDone(j.done); setSent(null);
  }
  async function copy(path: string) {
    const url = `${window.location.origin}${path}`;
    try { await navigator.clipboard.writeText(url); } catch { await alertDialog(url); }
  }

  if (!rows || !totals) return null;
  const depts = [...new Set(rows.map(r => r.department))];
  const changed = [...rows.filter(r => r.change).map(r => ({ rowId: r.rowId, position: r.position, name: r.moved?.kind === "crew" ? r.moved.name : r.name, label: r.changeLabel!, was: r.wasRun, now: r.run as RunDay[] | null, moved: r.moved! })),
    ...gone.map(g => ({ rowId: g.rowId, position: g.position, name: g.name, label: g.changeLabel, was: g.run, now: null, moved: g.moved }))];
  const toSend = changed.filter(x => !skip.has(x.rowId));
  const movedCount = rows.filter(r => r.moved).length + gone.length;
  async function sendChanges() {
    setBusy(true);
    let res: Response;
    try { res = await fetch(`${U}/changes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rowIds: toSend.map(x => x.rowId) }) }); }
    catch { alertDialog("Couldn't reach the Hub. Check your connection and try again."); return; }
    finally { setBusy(false); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { await alertDialog(j.error ?? "That didn't work. Try again."); return; }
    take(j); setSkip(new Set()); setDone(null);
    setSent(`Sent ${j.done.length} ${j.done.length === 1 ? "change" : "changes"}${j.told ? `: ${j.told} ${j.told === 1 ? "person" : "people"} told` : ""}.`);
  }

  // Until it's signed off (again): no booking, just what's waiting and the money
  if (status !== "signed_off") return (
    <>
      {movedCount > 0 && <p role="note" className="text-sm rounded p-3 m-0" style={{ background: "rgba(245,158,11,0.12)", color: "#fcd34d" }}>{movedCount} {movedCount === 1 ? "row has" : "rows have"} already been moved across into crewing. Once this coster is signed off again, you can send the people booked any changes from here.</p>}
      <PayMargin rows={rows} totals={totals} />
    </>
  );
  const noEmail = (done ?? []).flatMap(d => d.links.filter(l => !l.emailed).map(l => ({ ...l, position: d.position })));

  return (
    <>
    {(changed.length > 0 || sent) && (
      <section style={{ ...card, borderColor: "rgba(245,158,11,0.5)" }} className="p-4 space-y-2" aria-label="Changes to send">
        <h2 className="text-base font-semibold text-white m-0">Changes to send</h2>
        {sent && <p role="status" className="text-sm m-0" style={{ color: "#bbf7d0" }}>{sent}</p>}
        {changed.length > 0 && <>
          <p className="text-xs m-0" style={muted}>The coster changed after these were moved across. <strong>New days</strong>: everyone asked or booked is emailed the new days and pay, and anyone booked stays booked. <strong>Someone else</strong> or <strong>taken off</strong>: the crew job is removed and the people on it are told they&apos;re no longer needed (or their place on the crew list goes), so you can move the row across again.</p>
          <ul className="space-y-1 m-0 p-0 list-none">
            {changed.map(x => (
              <li key={x.rowId} className="rounded p-2 text-sm" style={{ border: "1px solid var(--psg-card-border)" }}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={!skip.has(x.rowId)} onChange={e => setSkip(s => { const n = new Set(s); if (e.target.checked) n.delete(x.rowId); else n.add(x.rowId); return n; })} />
                  <span className="min-w-0">
                    <span className="text-white font-semibold">{x.position || "Position"}</span><span style={muted}> · {x.name ?? "no one named"}</span>
                    <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded" style={{ background: "rgba(245,158,11,0.18)", color: "#fcd34d" }}>{x.label}</span>
                    <span className="block text-xs" style={muted}>{x.was && x.was.length ? `Was ${runLabel(x.was)}` : ""}{x.now ? ` · now ${runLabel(x.now)}` : ""}{x.moved.kind === "job" ? ` · ${x.moved.booked.length ? `booked: ${x.moved.booked.join(", ")}` : `${x.moved.asked} asked`}` : ` · on the crew list (${x.moved.bookedVia === "company" ? `via ${x.moved.viaCompany}` : "direct"})`}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" style={{ ...btn, opacity: toSend.length && !busy ? 1 : 0.5 }} disabled={!toSend.length || busy} onClick={sendChanges}>{busy ? "Sending…" : `Send ${toSend.length} ${toSend.length === 1 ? "change" : "changes"}`}</button>
        </>}
      </section>
    )}
    <section style={card} className="p-4 space-y-3" aria-label="Book the crew">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-white m-0">Book the crew</h2>
        <Link href={`/productions/${productionId}?section=crew`} style={link}>Open the production&apos;s crewing →</Link>
      </div>
      <p className="text-xs m-0" style={muted}>Say how each person is booked, then move them across. <strong>Via PSG</strong> makes one crew job for their whole run of days and asks them if they&apos;re free (or a shortlist, if no one&apos;s named), paid the day rate below. <strong>Via a company</strong> and <strong>direct</strong> go straight on the crew list, with no offer and no PSG pay. Contingency is never booked.</p>
      {rows.length === 0 && <p className="text-sm m-0" style={muted}>No rows with days to book.</p>}

      {done && (
        <div role="status" className="rounded p-3 text-sm space-y-1" style={{ background: "rgba(34,197,94,0.12)", color: "#bbf7d0" }}>
          <div>Moved {done.length} across: {done.filter(d => d.kind === "job").length} crew {done.filter(d => d.kind === "job").length === 1 ? "job" : "jobs"} ({done.reduce((a, d) => a + d.asked, 0)} asked, {done.reduce((a, d) => a + d.emailed, 0)} emailed), {done.filter(d => d.kind === "crew").length} straight on the crew list.</div>
          {noEmail.length > 0 && <div className="text-xs">Not emailed (no address, or email isn&apos;t set up), so send them their link: {noEmail.map((l, i) => <span key={i}>{i ? ", " : ""}{l.name} ({l.position}) <button type="button" style={link} onClick={() => copy(l.link)}>Copy link</button></span>)}</div>}
        </div>
      )}

      {depts.map(d => (
        <div key={d} className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: "#c7d2fe" }}>{d}</div>
          {rows.filter(r => r.department === d).map(r => {
            const c = ch(r);
            return (
              <div key={r.rowId} className="rounded p-2 space-y-2" style={{ border: "1px solid var(--psg-card-border)" }}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm text-white font-semibold">{r.position || "Position"} <span className="font-normal" style={muted}>· {r.name ?? "no one named"}{r.name && !r.onCrewList && !r.moved ? " (not on the crew list yet)" : ""}</span></div>
                    <details className="text-xs" style={muted}><summary className="cursor-pointer">{runLabel(r.run)}</summary><ul className="mt-1">{runLines(r.run).map((x, i) => <li key={i}>{x}</li>)}</ul></details>
                  </div>
                  {r.moved && r.change ? (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: "rgba(245,158,11,0.18)", color: "#fcd34d" }}>{r.changeLabel}: send it above</span>
                  ) : r.moved ? (
                    <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: "rgba(34,197,94,0.18)", color: "#86efac" }}>
                      {r.moved.kind === "job" ? (r.moved.booked.length ? `Booked: ${r.moved.booked.join(", ")}` : `Crew job · ${r.moved.asked} asked${r.moved.available ? `, ${r.moved.available} available` : ""}`)
                        : `On the crew list · ${r.moved.bookedVia === "company" ? `via ${r.moved.viaCompany}` : "direct"}`}
                    </span>
                  ) : (
                    <select aria-label={`How ${r.position || "this row"} is booked`} value={c.via} onChange={e => set(r, { via: e.target.value as Choice["via"] })} style={{ ...field, width: "auto" }}>
                      <option value="">Leave for now</option><option value="psg">Via PSG</option><option value="company">Via a company</option><option value="direct">Direct with the producer</option>
                    </select>
                  )}
                </div>
                {!r.moved && c.via && (
                  <div className="grid gap-2 sm:grid-cols-3">
                    {c.via === "psg" && (
                      <div><label className="text-xs" style={muted} htmlFor={`pay-${r.rowId}`}>Pay £ a day (what PSG pays them)</label>
                        <input id={`pay-${r.rowId}`} style={field} inputMode="decimal" value={c.payRate} onChange={e => set(r, { payRate: e.target.value })} placeholder={r.standardPay == null ? "No standard rate for this position" : ""} />
                        {Number(c.payRate) > 0 && <div className="text-xs mt-0.5" style={muted}>{gbp(Number(c.payRate))} × {daysWord(r.days)} = {gbp(Math.round(Number(c.payRate) * r.days * 100) / 100)}</div>}</div>
                    )}
                    {c.via === "company" && (
                      <div><label className="text-xs" style={muted} htmlFor={`co-${r.rowId}`}>Company *</label>
                        <input id={`co-${r.rowId}`} style={field} maxLength={120} value={c.viaCompany} onChange={e => set(r, { viaCompany: e.target.value })} placeholder="The agency or crewing company" /></div>
                    )}
                    {!r.crewId && r.name && (
                      <>
                        <div><label className="text-xs" style={muted} htmlFor={`em-${r.rowId}`}>{r.name}&apos;s email</label><input id={`em-${r.rowId}`} type="email" style={field} value={c.email} onChange={e => set(r, { email: e.target.value })} /></div>
                        <div><label className="text-xs" style={muted} htmlFor={`ph-${r.rowId}`}>or phone</label><input id={`ph-${r.rowId}`} type="tel" style={field} value={c.phone} onChange={e => set(r, { phone: e.target.value })} /></div>
                      </>
                    )}
                    {c.via === "psg" && !r.crewId && !r.name && (
                      <div className="sm:col-span-2 text-xs self-end" style={muted}>No one&apos;s named: {c.crewIds.length ? `${c.crewIds.length} picked to ask` : "pick who to ask"} · <button type="button" style={link} onClick={() => openPicker(r)}>{picking === r.rowId ? "Done" : "Pick people"}</button></div>
                    )}
                    {c.via !== "psg" && !r.crewId && !r.name && <p className="sm:col-span-2 text-xs m-0" style={{ color: "#fca5a5" }}>Name who&apos;s coming on the coster first.</p>}
                    {c.via === "psg" && r.crewId && !r.hasContact && <p className="sm:col-span-2 text-xs m-0" style={muted}>They have no email or phone on the crew list: copy their link to send it.</p>}
                  </div>
                )}
                {picking === r.rowId && (
                  <div className="rounded p-2 space-y-1" style={{ background: "rgba(255,255,255,0.04)" }}>
                    <input aria-label="Search the crew list" style={field} value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or discipline" />
                    {crew === null ? <p className="text-xs" style={muted}>Loading the crew list…</p> : choices.length === 0 ? <p className="text-xs" style={muted}>No one matches.</p> : (
                      <div className="max-h-48 overflow-y-auto">
                        {choices.map(p => (
                          <label key={p.id} className="flex items-center gap-2 py-0.5 text-sm text-white">
                            <input type="checkbox" checked={c.crewIds.includes(p.id)} onChange={e => set(r, { crewIds: e.target.checked ? [...c.crewIds, p.id] : c.crewIds.filter(x => x !== p.id) })} />
                            {p.name} <span className="text-xs" style={muted}>{p.discipline}{p.email ? "" : " · no email"}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {open.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="grid gap-2 sm:grid-cols-3">
            <div><label className="text-xs" style={muted} htmlFor="cc-call">Call time (for the crew)</label><input id="cc-call" type="time" style={field} value={shared.callTime} onChange={e => setShared({ ...shared, callTime: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className="text-xs" style={muted} htmlFor="cc-where">Where</label><input id="cc-where" style={field} maxLength={200} value={shared.location} onChange={e => setShared({ ...shared, location: e.target.value })} placeholder="e.g. the venue" /></div>
            <div className="sm:col-span-3"><label className="text-xs" style={muted} htmlFor="cc-notes">Notes for the crew</label><textarea id="cc-notes" rows={2} style={field} maxLength={2000} value={shared.notes} onChange={e => setShared({ ...shared, notes: e.target.value })} /></div>
          </div>
          <div className="flex flex-wrap gap-3 items-center">
            <button type="button" style={{ ...btn, opacity: chosen.length && !busy ? 1 : 0.5 }} disabled={!chosen.length || busy} onClick={move}>{busy ? "Moving…" : chosen.length ? `Move ${chosen.length} across` : "Move across"}</button>
            <button type="button" style={link} onClick={allPsg}>Set the rest to Via PSG</button>
            {chosen.length > 0 && <span className="text-xs" style={muted}>{chosen.map(r => `${r.position}: ${VIA_LABEL[ch(r).via]}`).join(" · ")}</span>}
          </div>
        </div>
      )}
    </section>
    <PayMargin rows={rows} totals={totals} />
    </>
  );
}

/** What each row charges the producer, what PSG pays, and the margin. PSG staff only: never on the producer's copy, the PDF or to crew. */
function PayMargin({ rows, totals }: { rows: Row[]; totals: Totals }) {
  const [open, setOpen] = useState(false);
  if (!rows.length) return null;
  const pct = totals.chargeWithPay ? Math.round((totals.margin / totals.chargeWithPay) * 1000) / 10 : null;
  const td = "px-2 py-1.5 text-right whitespace-nowrap";
  return (
    <section style={card} className="p-4 space-y-2" aria-label="Pay and margin">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="text-sm font-semibold text-white text-left">
        {open ? "▾" : "▸"} Pay and margin <span className="font-normal" style={muted}>· charge {gbp(totals.charge)} · pay {gbp(totals.pay)} · margin {gbp(totals.margin)}{pct != null ? ` (${pct}%)` : ""} · PSG staff only</span>
      </button>
      {open && <>
        <p className="text-xs m-0" style={muted}>Charge is what the producer pays for each row (rate × days). Pay is what PSG pays: the booked day rate once someone&apos;s moved across via PSG, otherwise the standard pay rate as a guide. People booked via a company or direct aren&apos;t paid by PSG, so they have no margin here. Contingency isn&apos;t counted, as it&apos;s never booked. Never shown to the producer, on the PDF or to crew.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr style={muted} className="text-xs">
              <th className="px-2 py-1 text-left font-semibold">Position</th><th className="px-2 py-1 text-left font-semibold">Name</th><th className={`${td} font-semibold`}>Days</th>
              <th className={`${td} font-semibold`}>Charge</th><th className={`${td} font-semibold`}>Pay</th><th className={`${td} font-semibold`}>Margin</th>
            </tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.rowId} style={{ borderTop: "1px solid var(--psg-card-border)" }}>
                  <td className="px-2 py-1.5 text-white">{r.position || "Position"}</td>
                  <td className="px-2 py-1.5" style={muted}>{r.name ?? "—"}</td>
                  <td className={td} style={muted}>{daysWord(r.days)}</td>
                  <td className={`${td} text-white`}>{r.charge == null ? "—" : gbp(r.charge)}</td>
                  <td className={td} style={r.payFrom === "standard" ? muted : { color: "#fff" }} title={r.payFrom === "standard" ? "The standard pay rate, as a guide: not booked yet" : undefined}>
                    {r.payFrom === "none" ? (r.moved?.kind === "crew" ? (r.moved.bookedVia === "company" ? "Via company" : "Direct") : "—") : r.pay == null ? "No rate" : `${gbp(r.pay)}${r.payFrom === "standard" ? "*" : ""}`}
                  </td>
                  <td className={td} style={{ color: r.margin == null ? "var(--psg-muted)" : r.margin < 0 ? "#fca5a5" : "#86efac" }}>{r.margin == null ? "—" : gbp(r.margin)}</td>
                </tr>
              ))}
              <tr style={{ borderTop: "2px solid var(--psg-card-border)" }} className="font-semibold">
                <td className="px-2 py-1.5 text-white" colSpan={3}>Total</td>
                <td className={`${td} text-white`}>{gbp(totals.charge)}</td><td className={`${td} text-white`}>{gbp(totals.pay)}</td>
                <td className={td} style={{ color: totals.margin < 0 ? "#fca5a5" : "#86efac" }}>{gbp(totals.margin)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs m-0" style={muted}>* standard pay rate, not booked yet.{totals.noPay ? ` ${totals.noPay} ${totals.noPay === 1 ? "row has" : "rows have"} no PSG pay (via a company, direct, or no standard rate), so ${totals.noPay === 1 ? "it isn't" : "they aren't"} in the margin.` : ""}</p>
      </>}
    </section>
  );
}
