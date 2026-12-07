"use client";

// Add or edit a workshop staff profile (TWS stage rework step 2): name, photo, contact details,
// disciplines, experience, available dates and (for workshop managers and admins) day, week and
// month rates. Adding someone with an email gives them a basic Hub login: the invite link shows
// afterwards so it can be passed on if the email doesn't arrive.
import { useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { DEPARTMENTS, EXPERIENCE } from "@/lib/staffing";
import { btnSolid, btnLine, input, label as lbl, muted } from "@/lib/twsUi";

export type StaffProfileRow = {
  id: number; name: string; email: string | null; phone: string | null; photoUrl: string | null;
  primaryDiscipline: string | null; secondaryDiscipline: string | null; tertiaryDiscipline: string | null; experience: string | null;
  dayRate?: number | null; weekRate?: number | null; monthRate?: number | null; notes: string | null; archived: boolean;
  invitedAt: string | null; login: "login" | "invited" | "none" | "no_email";
  crewId?: number | null; directory?: "none" | "tws" | "both";
  availability: { id: number; fromDate: string; toDate: string; note: string | null }[];
};
type Avail = { from: string; to: string; note: string };
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const d10 = (iso: string) => iso.slice(0, 10);

export default function StaffForm({ slug, initial, canSeeRates, onSaved, onCancel }: {
  slug: string; initial?: StaffProfileRow; canSeeRates: boolean;
  onSaved: (p: StaffProfileRow, invite: { link: string; emailed: boolean } | null) => void; onCancel: () => void;
}) {
  const [f, setF] = useState({
    name: initial?.name ?? "", email: initial?.email ?? "", phone: initial?.phone ?? "",
    primaryDiscipline: initial?.primaryDiscipline ?? "", secondaryDiscipline: initial?.secondaryDiscipline ?? "", tertiaryDiscipline: initial?.tertiaryDiscipline ?? "",
    experience: initial?.experience ?? "", dayRate: str(initial?.dayRate), weekRate: str(initial?.weekRate), monthRate: str(initial?.monthRate), notes: initial?.notes ?? "",
  });
  const [avail, setAvail] = useState<Avail[]>(initial?.availability.map(a => ({ from: d10(a.fromDate), to: d10(a.toDate), note: a.note ?? "" })) ?? []);
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const body: Record<string, unknown> = { ...f, availability: avail.filter(a => a.from && a.to) };
    if (!canSeeRates) { delete body.dayRate; delete body.weekRate; delete body.monthRate; }
    // finally: the busy flag always resets, even if the network drops
    let res: Response;
    try { res = await fetch(initial ? `/api/staff-profiles/${initial.id}` : `/api/spaces/${slug}/staff`, { method: initial ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); }
    catch { setBusy(false); return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    try {
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return alertDialog(d.error ?? "That didn't save");
      let saved: StaffProfileRow = initial ? d : d.profile;
      if (photo) {
        const fd = new FormData(); fd.append("photo", photo);
        const pr = await fetch(`/api/staff-profiles/${saved.id}/photo`, { method: "POST", body: fd }).catch(() => null);
        const pd = await pr?.json().catch(() => ({}));
        if (pr?.ok) saved = { ...saved, photoUrl: pd.photoUrl }; else await alertDialog(pd?.error ?? "The photo didn't upload");
      }
      onSaved(saved, d.invite ?? null);
    } finally { setBusy(false); }
  }

  const disc = (id: string, label: string, k: "primaryDiscipline" | "secondaryDiscipline" | "tertiaryDiscipline") => (
    <div><label style={lbl} htmlFor={id}>{label}</label><select id={id} style={input} value={f[k]} onChange={set(k)}><option value="">—</option>{DEPARTMENTS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}</select></div>
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-3 p-4" style={{ border: "2px solid var(--tws-char)", background: "var(--tws-card)" }} aria-label={initial ? `Edit ${initial.name}` : "Add a staff member"}>
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        <div><label style={lbl} htmlFor="sf-name">Name</label><input id="sf-name" style={input} required maxLength={120} value={f.name} onChange={set("name")} /></div>
        <div><label style={lbl} htmlFor="sf-email">Email (gives them a login)</label><input id="sf-email" type="email" style={input} maxLength={200} value={f.email} onChange={set("email")} /></div>
        <div><label style={lbl} htmlFor="sf-phone">Phone</label><input id="sf-phone" type="tel" style={input} maxLength={40} value={f.phone} onChange={set("phone")} /></div>
        {disc("sf-d1", "Main discipline", "primaryDiscipline")}
        {disc("sf-d2", "Second discipline", "secondaryDiscipline")}
        {disc("sf-d3", "Third discipline", "tertiaryDiscipline")}
        <div><label style={lbl} htmlFor="sf-exp">Experience</label><select id="sf-exp" style={input} value={f.experience} onChange={set("experience")}><option value="">—</option>{Object.entries(EXPERIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label style={lbl} htmlFor="sf-photo">Photo (JPEG, PNG or WebP)</label><input id="sf-photo" type="file" accept="image/jpeg,image/png,image/webp" style={input} onChange={e => setPhoto(e.target.files?.[0] ?? null)} /></div>
      </div>
      {canSeeRates && (
        <div className="grid gap-3 grid-cols-3">
          <div><label style={lbl} htmlFor="sf-day">Day rate £</label><input id="sf-day" style={input} inputMode="decimal" value={f.dayRate} onChange={set("dayRate")} /></div>
          <div><label style={lbl} htmlFor="sf-week">Week rate £</label><input id="sf-week" style={input} inputMode="decimal" value={f.weekRate} onChange={set("weekRate")} /></div>
          <div><label style={lbl} htmlFor="sf-month">Month rate £</label><input id="sf-month" style={input} inputMode="decimal" value={f.monthRate} onChange={set("monthRate")} /></div>
        </div>
      )}
      <fieldset className="flex flex-col gap-2" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={lbl}>Dates available</legend>
        {avail.map((a, i) => (
          <div key={i} className="flex gap-2 flex-wrap items-center">
            <input type="date" aria-label="Available from" style={{ ...input, width: "auto" }} value={a.from} onChange={e => setAvail(avail.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
            <span className="text-sm" style={muted}>to</span>
            <input type="date" aria-label="Available to" style={{ ...input, width: "auto" }} min={a.from} value={a.to} onChange={e => setAvail(avail.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
            <input aria-label="Note" placeholder="Note (optional)" style={{ ...input, flex: 1, minWidth: 140 }} maxLength={200} value={a.note} onChange={e => setAvail(avail.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
            <button type="button" className="text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setAvail(avail.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="self-start text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setAvail([...avail, { from: "", to: "", note: "" }])}>+ Add available dates</button>
      </fieldset>
      <div><label style={lbl} htmlFor="sf-notes">Notes</label><textarea id="sf-notes" style={input} rows={2} maxLength={2000} value={f.notes} onChange={set("notes")} /></div>
      <div className="flex gap-2"><button type="submit" style={btnSolid} disabled={busy}>{initial ? "Save" : "Add staff member"}</button><button type="button" style={btnLine} onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
