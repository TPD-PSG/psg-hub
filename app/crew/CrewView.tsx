"use client";

import { useEffect, useState } from "react";
import type { CompanyUse } from "@/lib/crewCompaniesCore";
import Link from "next/link";
import ExportMenu from "@/components/ExportMenu";
import { exportCrewPDF, exportCrewXLSX } from "@/lib/exports";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import CrewPayDays from "@/components/CrewPayDays";
import CrewPrivateViewers from "@/components/CrewPrivateViewers";
import CrewSignups from "@/components/CrewSignups";
import { WORKER_TYPES, WORKS_FOR, readSkills, type DirectoryType, type WorksFor } from "@/lib/crewCore";
import { LEVELS } from "@/lib/skillsCore";
import { useCrewHref } from "@/components/CrewBase";

type InviteResult = { id: number; name: string; ok: boolean; error?: string; linked?: boolean; emailed?: boolean; link?: string | null };
/** Where someone is with the crew app: has it, invited, can be invited, or no email to invite. */
const appState = (m: { userId?: number | null; appInvitedAt?: string | null; email: string | null }) =>
  m.userId ? "has" : m.appInvitedAt ? "invited" : m.email?.includes("@") ? "none" : "noEmail";

export type CrewMember = {
  id: number;
  name: string;
  discipline: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  homePostcode?: string | null;
  supplierPostcode?: string | null; // found in their supplier card's address, used when Home postcode is empty
  isFreelance: boolean;
  userId?: number | null; // their crew app login, once they have one
  appInvitedAt?: string | null; // invited to the crew app, link still open (11 Dec 2026)
  workerType?: string; // freelancer | crew (replacing TeamTrack, stage 0)
  worksFor?: string; // psg | tws | both
  skills?: string; // JSON list of other jobs they can do (stage 1a)
  insuranceProvider: string | null;
  insurancePolicyNo: string | null;
  insuranceExpiry: string | null;
  insuranceCoverType: string | null;
  notes: string | null;
  productions: { id: number; production: { id: number; name: string } }[];
};

export const DISCIPLINES = [
  "Production Manager", "Stage Manager", "Deputy Stage Manager", "Assistant Stage Manager",
  "Set Designer", "Costume Designer", "Lighting Designer", "Sound Designer",
  "Video Designer", "Choreographer", "Musical Director", "Director",
  "Head of Lighting", "Head of Sound", "Head of Video", "Head of Wardrobe",
  "Head of Wigs", "Head of Props", "Head of Scenery",
  "Carpenter", "Rigger", "Electrician", "Audio Technician", "Video Technician",
  "Wardrobe Supervisor", "Dresser", "Driver", "Production Assistant", "Other",
];

const COVER_TYPES = ["PLI", "Employers Liability", "PLI & Employers Liability", "Public Liability", "Other"];

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

const BLANK = {
  name: "", discipline: "Production Manager", phone: "", email: "",
  company: "", homePostcode: "", supplierPostcode: null as string | null, isFreelance: true, workerType: "freelancer" as DirectoryType, worksFor: "psg" as WorksFor,
  insuranceProvider: "", insurancePolicyNo: "", insuranceExpiry: "", insuranceCoverType: "",
  notes: "",
};


/** Freelancer or crew; older entries without a type fall back to the Freelance tick. */
const typeOf = (m: CrewMember): DirectoryType => m.workerType === "crew" ? "crew" : m.workerType === "freelancer" ? "freelancer" : m.isFreelance ? "freelancer" : "crew";

function isExpiringSoon(expiry: string | null) {
  if (!expiry) return false;
  const days = (new Date(expiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
  return days < 60;
}
function isExpired(expiry: string | null) {
  if (!expiry) return false;
  return new Date(expiry) < new Date();
}

// The list arrives with the page (loaded on the server by page.tsx); if that failed it loads here
export default function CrewView({ initial, initialSearch = "", openSignups = false }: { initial: CrewMember[] | null; initialSearch?: string; openSignups?: boolean }) {
  const h = useCrewHref(); // crewing links stay inside the Rentals & Crew space
  const [crew, setCrew] = useState<CrewMember[]>(initial ?? []);
  const [search, setSearch] = useState(initialSearch);
  const [filterDiscipline, setFilterDiscipline] = useState("All");
  const [filterType, setFilterType] = useState("all");
  // Skill ratings (7 Dec 2026): find people rated at a level or above for a skill
  const [skillGroups, setSkillGroups] = useState<{ id: number; name: string; skills: { id: number; name: string }[] }[]>([]);
  const [levels, setLevels] = useState<Record<number, Record<number, number>>>({});
  const [filterSkill, setFilterSkill] = useState(0);
  const [minLevel, setMinLevel] = useState(1);
  // Which PSG companies have used each person (14 Dec 2026): from confirmed crew bookings and show crew
  const [usedBy, setUsedBy] = useState<Record<number, CompanyUse[]>>({});
  const [filterUsedBy, setFilterUsedBy] = useState("any"); // any | none | <entityId>
  useEffect(() => { fetch("/api/crew/companies").then(r => (r.ok ? r.json() : null)).then(d => { if (d?.byCrew) setUsedBy(d.byCrew); }).catch(() => {}); }, []);
  const usedByCompanies = [...new Map(Object.values(usedBy).flat().map(u => [u.entityId, u.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  useEffect(() => { fetch("/api/crew/skills?levels=1").then(r => r.json()).then(d => { if (d.groups) { setSkillGroups(d.groups); setLevels(d.levels ?? {}); } }).catch(() => {}); }, []);
  const [showForm, setShowForm] = useState(false);
  const [editMember, setEditMember] = useState<CrewMember | null>(null);
  const [form, setForm] = useState<typeof BLANK & { id?: number }>(BLANK);
  // Crew app invites from the list (11 Dec 2026): tick people, invite them all
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [inviting, setInviting] = useState(false);
  const [sent, setSent] = useState<InviteResult[] | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial) reload(); }, []);

  async function reload() {
    const data = await fetch("/api/crew").then((r) => r.json());
    setCrew(data);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (form.id) {
      await fetch(`/api/crew/${form.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    } else {
      await fetch("/api/crew", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    }
    setShowForm(false);
    setEditMember(null);
    setForm(BLANK);
    reload();
  }

  async function inviteTicked() {
    const ids = [...picked];
    if (!ids.length) return;
    if (!await confirmDialog(`Invite ${ids.length} ${ids.length === 1 ? "person" : "people"} to the crew app? Each gets an email with a link to set their password (it lasts 7 days).`, { confirmLabel: "Invite" })) return;
    setInviting(true);
    const r = await fetch("/api/crew/app-invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setInviting(false);
    if (!r || !r.ok) { await alertDialog(j.error ?? "Couldn't reach the Hub. Check your connection and try again."); return; }
    setSent(j.results);
    setPicked(new Set());
    reload();
  }

  async function deleteMember(id: number, name: string) {
    if (!await confirmDialog(`Delete ${name} from the crew database?`)) return;
    await fetch(`/api/crew/${id}`, { method: "DELETE" });
    reload();
  }

  function openEdit(m: CrewMember) {
    setForm({
      ...m,
      workerType: (m.workerType === "crew" ? "crew" : m.workerType === "freelancer" ? "freelancer" : m.isFreelance ? "freelancer" : "crew") as DirectoryType,
      worksFor: (m.worksFor === "tws" || m.worksFor === "both" ? m.worksFor : "psg") as WorksFor,
      phone: m.phone ?? "",
      email: m.email ?? "",
      company: m.company ?? "",
      homePostcode: m.homePostcode ?? "",
      supplierPostcode: m.supplierPostcode ?? null,
      insuranceProvider: m.insuranceProvider ?? "",
      insurancePolicyNo: m.insurancePolicyNo ?? "",
      insuranceExpiry: m.insuranceExpiry ? m.insuranceExpiry.slice(0, 10) : "",
      insuranceCoverType: m.insuranceCoverType ?? "",
      notes: m.notes ?? "",
    });
    setEditMember(m);
    setShowForm(true);
  }

  const disciplines = ["All", ...Array.from(new Set(crew.map((c) => c.discipline))).sort()];

  const filtered = crew.filter((m) => {
    const q = search.toLowerCase();
    const matchSearch = !search || m.name.toLowerCase().includes(q) || m.discipline.toLowerCase().includes(q) || (m.company ?? "").toLowerCase().includes(q) || readSkills(m.skills).some(s => s.toLowerCase().includes(q));
    const matchDiscipline = filterDiscipline === "All" || m.discipline === filterDiscipline;
    const matchType = filterType === "all" || typeOf(m) === filterType || (filterType === "tws" && (m.worksFor === "tws" || m.worksFor === "both"));
    const matchSkill = !filterSkill || (levels[m.id]?.[filterSkill] ?? 0) >= minLevel;
    const used = usedBy[m.id] ?? [];
    const matchUsed = filterUsedBy === "any" || (filterUsedBy === "none" ? used.length === 0 : used.some(u => String(u.entityId) === filterUsedBy));
    return matchSearch && matchDiscipline && matchType && matchSkill && matchUsed;
  });

  const expiredCount = crew.filter((m) => isExpired(m.insuranceExpiry)).length;
  const expiringSoonCount = crew.filter((m) => !isExpired(m.insuranceExpiry) && isExpiringSoon(m.insuranceExpiry)).length;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Crew</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>{crew.length} members</p>
        </div>
        <div className="flex gap-2">
          <ExportMenu actions={[
            { label: "Export PDF", onClick: () => exportCrewPDF("All Crew", filtered) },
            { label: "Export Excel", onClick: () => void exportCrewXLSX("All Crew", filtered) },
          ]} />
          <button
            onClick={() => { setForm(BLANK); setEditMember(null); setShowForm(true); }}
            className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity"
            style={{ backgroundColor: "var(--psg-blue)" }}
          >
            + Add Crew Member
          </button>
        </div>
      </div>

      {/* People who signed up through the public link (stage 1c) */}
      <CrewSignups open={openSignups} onAdded={reload} />

      {/* Pay rates and IR35 have their own page (stage 4a; the Crew page is PSG staff only) */}
      <Link href={h("/crew/rates")} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm hover:opacity-90" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <span className="font-semibold text-white">Rates and IR35</span>
        <span style={{ color: "var(--psg-muted)" }}>Rate card by role, own rates, freelancers&apos; IR35 →</span>
      </Link>
      <Link href={h("/crew/switch-over")} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm hover:opacity-90" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <span className="font-semibold text-white">Switch off TeamTrack</span>
        <span style={{ color: "var(--psg-muted)" }}>Checklist and one pay run side by side →</span>
      </Link>
      <Link href={h("/crew/skills")} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm hover:opacity-90" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <span className="font-semibold text-white">Skills list</span>
        <span style={{ color: "var(--psg-muted)" }}>The skills everyone is rated on, in groups →</span>
      </Link>
      <Link href={h("/crew/import")} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm hover:opacity-90" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <span className="font-semibold text-white">Import from TeamTrack</span>
        <span style={{ color: "var(--psg-muted)" }}>Bring people in from a TeamTrack export, with a dry run first →</span>
      </Link>
      <CrewPayDays />
      <CrewPrivateViewers />

      {/* Insurance alerts */}
      {(expiredCount > 0 || expiringSoonCount > 0) && (
        <div className="flex gap-3 flex-wrap">
          {expiredCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-red-500/40 bg-red-900/20 text-sm text-red-300">
              <span className="font-semibold">⚠ {expiredCount} expired</span> insurance {expiredCount === 1 ? "policy" : "policies"}
            </div>
          )}
          {expiringSoonCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-yellow-500/40 bg-yellow-900/20 text-sm text-yellow-300">
              <span className="font-semibold">⚠ {expiringSoonCount}</span> expiring within 60 days
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input
          className={inp + " max-w-xs"}
          style={inpStyle}
          placeholder="Search name, skill, company…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className={inp + " w-auto"} style={inpStyle} value={filterDiscipline} onChange={(e) => setFilterDiscipline(e.target.value)}>
          {disciplines.map((d) => <option key={d}>{d}</option>)}
        </select>
        <select aria-label="Type" className={inp + " w-auto"} style={inpStyle} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
          <option value="all">Freelancers and crew</option>
          <option value="freelancer">Freelancers only</option>
          <option value="crew">Crew only</option>
          <option value="tws">TWS people</option>
        </select>
        {usedByCompanies.length > 0 && (
          <select aria-label="Worked for" className={inp + " w-auto"} style={inpStyle} value={filterUsedBy} onChange={(e) => setFilterUsedBy(e.target.value)}>
            <option value="any">Worked for any company</option>
            {usedByCompanies.map(([id, name]) => <option key={id} value={String(id)}>Worked for {name}</option>)}
            <option value="none">Not booked yet</option>
          </select>
        )}
        {skillGroups.length > 0 && (
          <>
            <select aria-label="Skill" className={inp + " w-auto"} style={inpStyle} value={filterSkill} onChange={(e) => setFilterSkill(Number(e.target.value))}>
              <option value={0}>Any skill</option>
              {skillGroups.map(g => <optgroup key={g.id} label={g.name}>{g.skills.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</optgroup>)}
            </select>
            {filterSkill > 0 && (
              <select aria-label="At least" className={inp + " w-auto"} style={inpStyle} value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}>
                {LEVELS.slice(1).map((l, i) => <option key={l} value={i + 1}>{l} or above</option>)}
              </select>
            )}
          </>
        )}
      </div>

      {/* Crew app invites (11 Dec 2026) */}
      {sent && (
        <div className="rounded-lg border p-4 space-y-2 text-sm" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }} aria-label="Invites sent">
          <div className="flex justify-between gap-3"><span className="font-semibold text-white">Crew app invites</span><button onClick={() => setSent(null)} className="text-xs" style={{ color: "var(--psg-muted)" }}>Close</button></div>
          <ul className="space-y-1">
            {sent.map(x => (
              <li key={x.id} style={{ color: x.ok ? undefined : "var(--psg-muted)" }}>
                <span className="text-white">{x.name}</span>: {!x.ok ? `not invited. ${x.error}` : x.linked ? "linked to the login they already have, so they can open the app now" : x.emailed ? "invite emailed" : <>the email couldn&apos;t go from here. Send them this link: <span className="select-all break-all">{`${window.location.origin}${x.link}`}</span></>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {filtered.length > 0 && (
        <div className="flex items-center gap-3 flex-wrap text-sm">
          <button onClick={() => setPicked(new Set(filtered.filter(m => appState(m) === "none").map(m => m.id)))} className="px-3 py-1.5 rounded border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Tick everyone shown not yet invited</button>
          {picked.size > 0 && (
            <>
              <button disabled={inviting} onClick={inviteTicked} className="px-3 py-1.5 rounded font-semibold text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>{inviting ? "Inviting…" : `Invite ${picked.size} to the crew app`}</button>
              <button onClick={() => setPicked(new Set())} className="text-xs" style={{ color: "var(--psg-muted)" }}>Clear ticks</button>
            </>
          )}
        </div>
      )}

      {/* Crew table */}
      {filtered.length === 0 ? (
        <p className="text-center py-16" style={{ color: "var(--psg-muted)" }}>
          {crew.length === 0 ? "No crew members yet." : "No results."}
        </p>
      ) : (
        <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.03)" }}>
                <th className="pl-4 py-3 w-8"><span className="sr-only">Pick</span></th>
                <th className="px-4 py-3 text-left font-medium text-white">Name</th>
                <th className="px-4 py-3 text-left font-medium text-white">Discipline</th>
                <th className="px-4 py-3 text-left font-medium text-white">Contact</th>
                <th className="px-4 py-3 text-left font-medium text-white">Crew app</th>
                <th className="px-4 py-3 text-left font-medium text-white">Company</th>
                <th className="px-4 py-3 text-left font-medium text-white" title="PSG companies that have booked them: confirmed crew bookings and show crew">Worked for</th>
                <th className="px-4 py-3 text-left font-medium text-white">Insurance</th>
                <th className="px-4 py-3 text-left font-medium text-white">Productions</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => {
                const expired = isExpired(m.insuranceExpiry);
                const expiringSoon = !expired && isExpiringSoon(m.insuranceExpiry);
                return (
                  <tr key={m.id} className="border-t hover:bg-white/5 transition-colors group" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="pl-4 py-3">
                      <input type="checkbox" aria-label={`Pick ${m.name}`} disabled={appState(m) === "has" || appState(m) === "noEmail"} checked={picked.has(m.id)}
                        onChange={e => setPicked(p => { const n = new Set(p); if (e.target.checked) n.add(m.id); else n.delete(m.id); return n; })} />
                    </td>
                    <td className="px-4 py-3">
                      <Link href={h(`/crew/${m.id}`)} className="font-medium text-white hover:underline">{m.name}</Link>
                      <span className={`ml-2 text-xs px-1.5 py-0.5 rounded ${typeOf(m) === "crew" ? "bg-teal-900/50 text-teal-300" : "bg-white/10"}`} style={typeOf(m) === "crew" ? undefined : { color: "var(--psg-muted)" }}>{WORKER_TYPES[typeOf(m)]}</span>
                      {m.worksFor && m.worksFor !== "psg" && <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-amber-900/40 text-amber-300">{m.worksFor === "tws" ? "TWS" : "PSG + TWS"}</span>}
                    </td>
                    <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{m.discipline}{readSkills(m.skills).length > 0 && <div className="text-xs">also {readSkills(m.skills).join(", ")}</div>}</td>
                    <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                      {m.email && <div>{m.email}</div>}
                      {m.phone && <div>{m.phone}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap">
                      {appState(m) === "has" ? <span className="px-2 py-0.5 rounded-full font-medium bg-green-900/40 text-green-400">Has the app</span>
                        : appState(m) === "invited" ? <span className="px-2 py-0.5 rounded-full font-medium bg-yellow-900/60 text-yellow-300">Invited {fmtDate(m.appInvitedAt!)}</span>
                        : appState(m) === "none" ? <span style={{ color: "var(--psg-muted)" }}>Not invited</span>
                        : <span style={{ color: "var(--psg-muted)" }}>No email</span>}
                    </td>
                    <td className="px-4 py-3 text-sm" style={{ color: "var(--psg-muted)" }}>{m.company || "—"}</td>
                    <td className="px-4 py-3 text-xs">
                      {(usedBy[m.id] ?? []).length === 0 ? <span style={{ color: "var(--psg-muted)" }}>—</span> : (
                        <div className="flex flex-wrap gap-1">
                          {usedBy[m.id].map(u => (
                            <span key={u.entityId} className="px-1.5 py-0.5 rounded whitespace-nowrap" style={{ backgroundColor: `${u.color ?? "#64748b"}33`, color: "white" }}
                              title={`${u.times} booking${u.times === 1 ? "" : "s"}${u.last ? `, latest ${fmtDate(u.last)}` : ""}`}>
                              {u.name} ×{u.times}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {m.insuranceExpiry ? (
                        <span className={`px-2 py-0.5 rounded-full font-medium ${expired ? "bg-red-900/60 text-red-300" : expiringSoon ? "bg-yellow-900/60 text-yellow-300" : "bg-green-900/40 text-green-400"}`}>
                          {expired ? "Expired" : expiringSoon ? "Expiring" : "Valid"} · {fmtDate(m.insuranceExpiry)}
                        </span>
                      ) : (
                        <span style={{ color: "var(--psg-muted)" }}>—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                      {m.productions.length > 0 ? m.productions.map((p) => p.production.name).join(", ") : "—"}
                    </td>
                    <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity">
                      <div className="flex gap-3">
                        <button onClick={() => openEdit(m)} className="text-xs text-blue-400 hover:text-blue-300">Edit</button>
                        <button onClick={() => deleteMember(m.id, m.name)} className="text-xs text-red-400 hover:text-red-300">Delete</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal: Add / Edit */}
      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold text-white">{editMember ? "Edit Crew Member" : "Add Crew Member"}</h2>
              <button onClick={() => { setShowForm(false); setForm(BLANK); }} className="text-xl hover:text-white transition-colors" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={save} className="px-5 py-4 space-y-4">
              {/* Personal */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Personal Details</p>
                <div className="grid grid-cols-2 gap-3">
                  <F label="Name *" full>
                    <input required className={inp} style={inpStyle} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                  </F>
                  <F label="Discipline">
                    <select className={inp} style={inpStyle} value={form.discipline} onChange={(e) => setForm((f) => ({ ...f, discipline: e.target.value }))}>
                      {DISCIPLINES.map((d) => <option key={d}>{d}</option>)}
                    </select>
                  </F>
                  <F label="Phone">
                    <input type="tel" className={inp} style={inpStyle} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
                  </F>
                  <F label="Email">
                    <input type="email" className={inp} style={inpStyle} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
                  </F>
                  <F label="Company">
                    <input className={inp} style={inpStyle} value={form.company} onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))} placeholder="If they work through a company" />
                  </F>
                  <F label="Home postcode">
                    <input className={inp} style={inpStyle} value={form.homePostcode ?? ""} maxLength={10} onChange={(e) => setForm((f) => ({ ...f, homePostcode: e.target.value }))} placeholder={form.supplierPostcode ? `${form.supplierPostcode} (from their supplier card)` : "For mileage on expenses, e.g. SW19 1AA"} />
                  </F>
                  <F label="Type">
                    <select aria-label="Type" className={inp} style={inpStyle} value={form.workerType} onChange={(e) => setForm((f) => ({ ...f, workerType: e.target.value as DirectoryType, isFreelance: e.target.value === "freelancer" }))}>
                      <option value="freelancer">Freelancer</option>
                      <option value="crew">Crew</option>
                    </select>
                    <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>{form.workerType === "crew" ? "Self-billed by the Hub on crew pay days. No hotel unless agreed." : "Invoices us against a PO. Hotels booked by PSG."}</p>
                  </F>
                  <F label="Works for">
                    <select aria-label="Works for" className={inp} style={inpStyle} value={form.worksFor} onChange={(e) => setForm((f) => ({ ...f, worksFor: e.target.value as WorksFor }))}>
                      {(Object.keys(WORKS_FOR) as WorksFor[]).map(k => <option key={k} value={k}>{WORKS_FOR[k]}</option>)}
                    </select>
                  </F>
                </div>
              </div>

              {/* Insurance */}
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Insurance</p>
                <div className="grid grid-cols-2 gap-3">
                  <F label="Provider">
                    <input className={inp} style={inpStyle} value={form.insuranceProvider} onChange={(e) => setForm((f) => ({ ...f, insuranceProvider: e.target.value }))} />
                  </F>
                  <F label="Policy Number">
                    <input className={inp} style={inpStyle} value={form.insurancePolicyNo} onChange={(e) => setForm((f) => ({ ...f, insurancePolicyNo: e.target.value }))} />
                  </F>
                  <F label="Expiry Date">
                    <input type="date" className={inp} style={inpStyle} value={form.insuranceExpiry} onChange={(e) => setForm((f) => ({ ...f, insuranceExpiry: e.target.value }))} />
                  </F>
                  <F label="Cover Type">
                    <select className={inp} style={inpStyle} value={form.insuranceCoverType} onChange={(e) => setForm((f) => ({ ...f, insuranceCoverType: e.target.value }))}>
                      <option value="">— select —</option>
                      {COVER_TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </F>
                </div>
              </div>

              {/* Notes */}
              <F label="Notes">
                <textarea rows={2} className={inp} style={inpStyle} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
              </F>

              <div className="flex gap-3 pt-2">
                <button type="submit" className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
                  {editMember ? "Save Changes" : "Add Member"}
                </button>
                <button type="button" onClick={() => { setShowForm(false); setForm(BLANK); }} className="border px-4 py-2 rounded text-sm hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function F({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={full ? "col-span-2" : ""}>
      {label && <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{label}</label>}
      {children}
    </div>
  );
}
