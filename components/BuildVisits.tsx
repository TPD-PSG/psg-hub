"use client";

// On a build: planned visits to the workshop (12 Dec 2026). A designer, client or anyone else coming in on a
// day. Stage Door's reception tablet lists today's under "Visiting today", so they sign in quickly, and the
// build's PM is told when they arrive. lib/jobVisits.ts
import { useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { contactRoleLabel } from "@/lib/jobDesignShared";
import { muted, link, btnSolid, btnLine, input, label as lbl, caps } from "@/lib/twsUi";
import type { JobContactRow } from "@/components/BuildDesign";

type Visit = { id: number; date: string; contactId: number | null; name: string; company: string | null; role: string | null; notes: string | null };
const londonDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
const dayText = (iso: string) => {
  const d = iso.slice(0, 10);
  if (d === londonDate()) return "Today";
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

export default function BuildVisits({ jobId, contacts }: { jobId: number; contacts: JobContactRow[] }) {
  const [visits, setVisits] = useState<Visit[] | null>(null);
  const [form, setForm] = useState<{ date: string; who: string; name: string; company: string; notes: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/jobs/${jobId}/visits`).then(r => (r.ok ? r.json() : [])).then(d => { if (live) setVisits(Array.isArray(d) ? d : []); }).catch(() => { if (live) setVisits([]); });
    return () => { live = false; };
  }, [jobId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    const body = form.who === "new" ? { date: form.date, name: form.name, company: form.company, notes: form.notes } : { date: form.date, contactId: Number(form.who), notes: form.notes };
    let res: Response;
    try { res = await fetch(`/api/jobs/${jobId}/visits`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch { return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(d.error ?? "Couldn't add the visit");
    setVisits(d); setForm(null);
  }
  async function remove(v: Visit) {
    if (!(await confirmDialog(`Remove ${v.name}'s visit on ${dayText(v.date)}?`))) return;
    const res = await fetch(`/api/jobs/${jobId}/visits/${v.id}`, { method: "DELETE" });
    if (res.ok) setVisits(vs => (vs ?? []).filter(x => x.id !== v.id));
  }
  const firstWho = () => String(contacts.find(c => c.role === "designer")?.id ?? contacts[0]?.id ?? "new");

  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-baseline gap-3"><span style={caps}>Visits to the workshop</span>
        {!form && <button type="button" onClick={() => setForm({ date: londonDate(), who: firstWho(), name: "", company: "", notes: "" })} className="text-[13px]" style={link}>+ Add a visit</button>}</div>
      {visits && visits.length === 0 && !form && <p className="text-sm" style={muted}>When the designer or client is coming in, add it here. They&apos;ll be under &ldquo;Visiting today&rdquo; on the reception tablet, and the build&apos;s PM is told when they arrive.</p>}
      {(visits ?? []).map(v => (
        <div key={v.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm group" style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
          <div className="min-w-0">
            <span className="text-xs font-bold mr-2" style={{ color: "var(--tws-accent-ink)" }}>{dayText(v.date)}</span>
            <strong>{v.name}</strong>{v.role && <span style={muted}> · {contactRoleLabel(v.role)}</span>}{v.company && <span style={muted}> · {v.company}</span>}
            {v.notes && <span className="block text-xs" style={muted}>{v.notes}</span>}
          </div>
          <button type="button" onClick={() => remove(v)} aria-label={`Remove ${v.name}'s visit`} className="text-xs opacity-0 group-hover:opacity-100 focus:opacity-100" style={{ color: "var(--tws-bad-ink)" }}>Remove</button>
        </div>
      ))}
      {form && (
        <form onSubmit={add} className="grid gap-2 sm:grid-cols-2 p-3" style={{ background: "var(--tws-ground)" }}>
          <div><label htmlFor="bv-date" style={lbl}>Day</label><input id="bv-date" type="date" required min={londonDate()} style={input} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></div>
          <div><label htmlFor="bv-who" style={lbl}>Who&apos;s coming</label>
            <select id="bv-who" style={input} value={form.who} onChange={e => setForm({ ...form, who: e.target.value })}>
              {contacts.map(c => <option key={c.id} value={c.id}>{c.name} ({contactRoleLabel(c.role)})</option>)}
              <option value="new">Someone else…</option>
            </select></div>
          {form.who === "new" && <>
            <div><label htmlFor="bv-name" style={lbl}>Name</label><input id="bv-name" required style={input} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label htmlFor="bv-company" style={lbl}>Company</label><input id="bv-company" style={input} value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} /></div>
          </>}
          <div className="sm:col-span-2"><label htmlFor="bv-notes" style={lbl}>Note (optional)</label><input id="bv-notes" style={input} maxLength={300} placeholder="e.g. Morning, to look at the paint samples" value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></div>
          <div className="flex gap-2"><button type="submit" disabled={busy} style={{ ...btnSolid, padding: "8px 14px" }}>Add visit</button><button type="button" onClick={() => setForm(null)} style={{ ...btnLine, padding: "8px 14px" }}>Cancel</button></div>
        </form>
      )}
    </div>
  );
}
