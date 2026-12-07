"use client";

// A workshop's staff (TWS stage rework step 2): everyone who can be booked on builds, with their
// photo, disciplines, experience, login and (for workshop managers and admins) rates. Search,
// filter by discipline, add, edit, give a login, or stop using someone.
// TeamTrack TWS part a: link someone to the crew directory ("Link a PSG freelancer"); "Also PSG" filter.
import { useMemo, useState } from "react";
import Link from "next/link";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import { DEPARTMENTS, EXPERIENCE, departmentLabel } from "@/lib/staffing";
import StaffForm, { type StaffProfileRow } from "@/components/staff/StaffForm";
import InviteLink from "@/components/staff/InviteLink";
import LinkPsg from "@/components/staff/LinkPsg";
import { card, muted, input, label as lbl, pageHeader } from "@/lib/twsUi";

const gbp = (n: number | null | undefined) => (n == null ? "—" : new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 }).format(n));
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const LOGIN = { login: "Has a login", invited: "Invited", none: "No login yet", no_email: "No email" } as const;

export default function StaffPage({ space, canSeeRates, initial }: { space: SpaceTheme; canSeeRates: boolean; initial: StaffProfileRow[] }) {
  const base = `/spaces/${space.slug}`;
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [disc, setDisc] = useState("all");
  const [showOld, setShowOld] = useState(false);
  const [editing, setEditing] = useState<StaffProfileRow | "new" | null>(null);
  const [invite, setInvite] = useState<{ name: string; link: string; emailed: boolean } | null>(null);
  const [linking, setLinking] = useState<StaffProfileRow | null>(null);
  const [alsoPsg, setAlsoPsg] = useState(false);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter(r => (showOld || !r.archived) && (!alsoPsg || r.directory === "both") && (disc === "all" || [r.primaryDiscipline, r.secondaryDiscipline, r.tertiaryDiscipline].includes(disc)) && (!t || r.name.toLowerCase().includes(t) || (r.email ?? "").includes(t)));
  }, [rows, q, disc, showOld, alsoPsg]);
  const old = rows.filter(r => r.archived).length;
  const put = (p: StaffProfileRow) => setRows(rs => (rs.some(r => r.id === p.id) ? rs.map(r => (r.id === p.id ? p : r)) : [...rs, p].sort((a, b) => a.name.localeCompare(b.name))));

  async function giveLogin(r: StaffProfileRow) {
    const res = await fetch(`/api/staff-profiles/${r.id}/invite`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(d.error ?? "That didn't work");
    setInvite({ name: r.name, ...d });
    put({ ...r, login: "invited", invitedAt: new Date().toISOString() });
  }
  async function stopUsing(r: StaffProfileRow) {
    if (r.archived) {
      const res = await fetch(`/api/staff-profiles/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ archived: false }) });
      if (res.ok) put(await res.json());
      return;
    }
    if (!(await confirmDialog(`Remove ${r.name}? If they've been on a build they're kept as not in use (the build keeps its record); otherwise they're deleted. Their Hub login, if they have one, isn't changed.`, { danger: true, confirmLabel: "Remove" }))) return;
    const res = await fetch(`/api/staff-profiles/${r.id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return alertDialog(d.error ?? "That didn't work");
    if (d.archived) put({ ...r, archived: true }); else setRows(rs => rs.filter(x => x.id !== r.id));
  }

  const th: React.CSSProperties = { textAlign: "left", fontSize: 12, color: "var(--tws-muted)", padding: "8px 10px", borderBottom: "2px solid var(--tws-line)", whiteSpace: "nowrap" };
  const td: React.CSSProperties = { padding: "8px 10px", borderBottom: "1px solid var(--tws-line)", verticalAlign: "top", fontSize: 14 };
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › Staff</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Staff</h1>
        <span className="text-sm" style={muted}>Everyone who can be booked on builds. Anyone with an email gets a basic login (their own work, safety and noticeboard).{canSeeRates ? " Only workshop managers and admins see rates." : ""}</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-4">
        {invite && <InviteLink name={invite.name} invite={invite} onClose={() => setInvite(null)} />}
        {linking && <LinkPsg key={linking.id} profile={linking} onClose={() => setLinking(null)}
          onChange={l => put({ ...linking, crewId: l?.crewId ?? null, directory: l ? (l.alsoPsg ? "both" : "tws") : "none" })} />}
        {editing && <StaffForm key={editing === "new" ? "new" : editing.id} slug={space.slug} initial={editing === "new" ? undefined : editing} canSeeRates={canSeeRates} onCancel={() => setEditing(null)}
          onSaved={(p, inv) => { put(p); setEditing(null); if (inv) setInvite({ name: p.name, ...inv }); }} />}
        <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Staff">
          <div className="flex gap-3 flex-wrap items-end">
            <div className="flex-1 min-w-[180px]"><label style={lbl} htmlFor="st-q">Search</label><input id="st-q" style={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Name or email" /></div>
            <div><label style={lbl} htmlFor="st-d">Discipline</label><select id="st-d" style={{ ...input, width: "auto" }} value={disc} onChange={e => setDisc(e.target.value)}><option value="all">All</option>{DEPARTMENTS.map(d => <option key={d.key} value={d.key}>{d.label}</option>)}</select></div>
            <label className="text-sm flex items-center gap-2 pb-2"><input type="checkbox" checked={alsoPsg} onChange={e => setAlsoPsg(e.target.checked)} />Also work for PSG</label>
            {!editing && <button type="button" className="text-sm font-semibold pb-2" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setEditing("new")}>+ Add a staff member</button>}
          </div>
          {shown.length === 0 ? <p className="text-sm" style={muted}>{rows.length ? "Nobody matches." : "No staff yet. Add the people you book on builds."}</p> : (
            <div className="overflow-x-auto"><table className="w-full" style={{ borderCollapse: "collapse" }}>
              <thead><tr>{["", "Name", "Disciplines", "Experience", "Available", "Login", "Crew directory", ...(canSeeRates ? ["Day", "Week", "Month"] : []), ""].map((h, i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
              <tbody>{shown.map(r => (
                <tr key={r.id} style={r.archived ? { opacity: 0.6 } : undefined}>
                  <td style={{ ...td, width: 52 }}>{r.photoUrl
                    // eslint-disable-next-line @next/next/no-img-element -- a private photo served by the Hub
                    ? <img src={r.photoUrl} alt="" width={40} height={40} style={{ width: 40, height: 40, objectFit: "cover" }} />
                    : <span aria-hidden="true" className="flex items-center justify-center font-bold" style={{ width: 40, height: 40, background: "var(--tws-tint)" }}>{r.name.split(/\s+/).map(w => w[0]).slice(0, 2).join("")}</span>}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{r.name}{r.archived ? " (not in use)" : ""}<span className="block text-xs font-normal" style={muted}>{[r.phone, r.email].filter(Boolean).join(" · ")}</span></td>
                  <td style={td}>{[r.primaryDiscipline, r.secondaryDiscipline, r.tertiaryDiscipline].filter(Boolean).map(departmentLabel).join(", ") || <span style={muted}>—</span>}</td>
                  <td style={td}>{r.experience ? EXPERIENCE[r.experience as keyof typeof EXPERIENCE] : <span style={muted}>—</span>}</td>
                  <td style={{ ...td, fontSize: 13 }}>{r.availability.length ? r.availability.map(a => `${day(a.fromDate)}–${day(a.toDate)}`).join(", ") : <span style={muted}>Not given</span>}</td>
                  <td style={{ ...td, fontSize: 13 }}>{LOGIN[r.login]}{r.login === "none" && !r.archived && <button type="button" className="block font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => giveLogin(r)}>Give them a login</button>}
                    {r.login === "invited" && !r.archived && <button type="button" className="block font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => giveLogin(r)}>Send again</button>}</td>
                  <td style={{ ...td, fontSize: 13 }}>{r.directory === "both" ? "Linked · also PSG" : r.directory === "tws" ? "Linked" : <span style={muted}>Not linked</span>}
                    {!r.archived && <button type="button" className="block font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setLinking(r)}>{r.directory && r.directory !== "none" ? "Open" : "Link a PSG freelancer"}</button>}</td>
                  {canSeeRates && <><td style={td}>{gbp(r.dayRate)}</td><td style={td}>{gbp(r.weekRate)}</td><td style={td}>{gbp(r.monthRate)}</td></>}
                  <td style={{ ...td, whiteSpace: "nowrap" }}><span className="flex gap-3 text-sm font-semibold" style={{ color: "var(--tws-accent-ink)" }}>
                    {!r.archived && <button type="button" onClick={() => setEditing(r)}>Edit</button>}
                    <button type="button" onClick={() => stopUsing(r)}>{r.archived ? "Use again" : "Remove"}</button></span></td>
                </tr>))}</tbody>
            </table></div>
          )}
          {old > 0 && <button type="button" className="self-start text-xs font-semibold" style={{ color: "var(--tws-accent-ink)" }} onClick={() => setShowOld(!showOld)}>{showOld ? "Hide" : "Show"} {old} not in use</button>}
        </section>
      </div>
    </>
  );
}
