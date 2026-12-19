"use client";

import RoleTemplates from "./RoleTemplates"; // 14 Dec 2026
import { EVENTS_ROLES } from "@/lib/eventsCore";
import { useEffect, useState } from "react";
import UserAvatar from "@/components/UserAvatar";
import { confirmDialog, alertDialog } from "@/components/Dialogs";
import HandoverDialog from "./HandoverDialog";

const PROD_SECTIONS = [
  { key: "schedule", label: "Schedule" },
  { key: "budget", label: "Budget" },
  { key: "crew", label: "Crew" },
  { key: "accommodation", label: "Accommodation" },
  { key: "haulage", label: "Haulage" },
  { key: "callsheets", label: "Production Schedules" },
  { key: "advancing", label: "Advancing" },
  { key: "rider", label: "Rider" },
  { key: "closedown", label: "Close-down" },
  { key: "contacts", label: "Contacts" },
  { key: "documents", label: "Documents" },
  { key: "links", label: "Links" },
  { key: "hs", label: "Health & Safety" },
  { key: "reports", label: "Show Reports" },
  { key: "tasks", label: "Tasks" },
];

const DEFAULT_HIDDEN_BY_ROLE: Record<string, string[]> = {
  client: ["budget", "crew", "advancing", "links", "closedown"],
  freelancer: ["budget", "crew", "advancing", "links", "closedown"],
};

const MODULES = [
  { key: "bd", label: "Business Dev" },
  { key: "productions", label: "Productions" },
  // Events (19 Dec 2026): the events team's section, with an events role; without it Events isn't in their menu
  { key: "events", label: "Events", note: "Events led by the events team. Pick their events role below. Anyone with Finance counts as Finance for Events." },
  { key: "crew", label: "Crew" }, // booking crew, the crew directory, rates and crew pay (replacing TeamTrack, 7 Dec 2026)
  { key: "venues", label: "Venues" },
  { key: "tasks", label: "Tasks" },
  { key: "property", label: "Property" },
  { key: "finance", label: "Finance" },
  { key: "sales", label: "Sales" },
  { key: "marketing", label: "Marketing" },
  { key: "suppliers", label: "Suppliers" }, // the Supplier register (9 Dec 2026: was checked but had no tick box)
  { key: "storage", label: "Storage" }, // the container yard and inside storage (9 Dec 2026)
  { key: "recruitment", label: "Recruitment" }, // jobs, applicants and offers (15 Dec 2026: could not be turned off)
  { key: "ask", label: "Ask the Hub" },
  { key: "roadmap", label: "Roadmap" },
  { key: "fun", label: "Fun Corner" },
  // The Apps space (13 Dec 2026): never on by default, only when ticked here
  { key: "apps", label: "Apps", note: "PSG's software: support, requests and billing across x-over, Stage Door, Stagecycle and Nightrun" },
];

type Permissions = { modules: string[]; allProductions: boolean; hiddenSections?: string[]; entityIds?: number[]; spaceEntityIds?: number[]; editProductions?: boolean; financeViewOnly?: boolean; projections?: boolean; seeSalaries?: boolean; appsManage?: boolean; appsSupportSignIn?: boolean; storageDelete?: boolean; materials?: boolean; eventsRole?: string };
export type User = {
  id: number; name: string; email: string; role: string; avatarUrl?: string | null;
  color?: string | null; permissions: string | null; createdAt: string; costDayRate?: number | null; homeEntityId?: number | null; clientId?: number | null;
  deactivatedAt?: string | null;
  totpOnAt?: string | null; // two-step sign-in on (13 Dec 2026)
  newLook?: boolean; // New look (beta) switched on for them
  homeRole?: string | null; // new look Home: director | pm | office
};
export type Production = { id: number; name: string; status: string };
export type Invite = { id: number; email: string; name: string; role: string; expiresAt: string; createdAt: string; expired: boolean };

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

function defaultPerms(): Permissions {
  return { modules: ["productions", "tasks"], allProductions: false };
}
function parsePerms(raw: string | null): Permissions {
  if (!raw) return defaultPerms();
  try { return JSON.parse(raw); } catch { return defaultPerms(); }
}

const BLANK = { name: "", email: "", password: "", role: "member", color: "", costDayRate: "", homeEntityId: "", clientId: "" };

const MEMBER_COLORS = ["#f59e0b","#10b981","#3b82f6","#8b5cf6","#ef4444","#06b6d4","#ec4899","#84cc16","#f97316","#14b8a6"];

const INVITE_BLANK = { name: "", email: "", role: "member", homeEntityId: "", clientId: "" };

type Company = { id: number; name: string; hasSpace: boolean; archived: boolean };

/**
 * "Companies they can see": all (the default), or only the ticked companies. Limits productions,
 * BD, quotes, jobs and company spaces to those companies; records with no company are hidden.
 * Stored as permissions.entityIds (spaceEntityIds was the spaces-only first version). Admins
 * always see everything. See lib/companyScope.
 */
function SpaceAccessPicker({ perms, setPerms, companies, name }: { perms: Permissions; setPerms: (fn: (p: Permissions) => Permissions) => void; companies: Company[]; name: string }) {
  if (!companies.length) return null;
  const current = perms.entityIds ?? perms.spaceEntityIds;
  const limited = Array.isArray(current);
  const ids = current ?? [];
  const set = (next: number[] | undefined) => setPerms(p => {
    const { entityIds, spaceEntityIds, ...rest } = p; void entityIds; void spaceEntityIds;
    return next === undefined ? rest : { ...rest, entityIds: next };
  });
  return (
    <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }}>
      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Companies they can see</div>
      <div className="space-y-2">
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="radio" name={name} checked={!limited} onChange={() => set(undefined)} className="w-4 h-4" />
          <span className="text-sm">All companies</span>
        </label>
        <label className="flex items-center gap-3 cursor-pointer">
          <input type="radio" name={name} checked={limited} onChange={() => set(ids)} className="w-4 h-4" />
          <span className="text-sm">Only these</span>
        </label>
        {limited && (
          <div className="ml-7 space-y-1">
            {companies.map(c => (
              <label key={c.id} className="flex items-center gap-2 cursor-pointer py-0.5">
                <input type="checkbox" className="w-4 h-4 rounded" checked={ids.includes(c.id)}
                  onChange={() => set(ids.includes(c.id) ? ids.filter(x => x !== c.id) : [...ids, c.id])} />
                <span className="text-sm">{c.name}{c.hasSpace ? " (and its space)" : ""}</span>
              </label>
            ))}
            {ids.length === 0 && <p className="text-xs" style={{ color: "#fbbf24" }}>Nothing ticked: they won&apos;t see any company&apos;s productions, deals, jobs or spaces.</p>}
          </div>
        )}
        <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Limits productions, business development, quotes, jobs, company spaces and Finance (invoices, payment runs, POs, money owed) to these companies. Pages that cover every company at once, such as the bank, VAT, Sage and cash flow, are closed to them. Records with no company set are hidden from them, so tag older productions and deals.</p>
      </div>
    </div>
  );
}

export type UsersInitial = { users: User[]; productions: Production[]; invites?: Invite[] } | null;

export default function UsersView({ initial }: { initial: UsersInitial }) {
  const [users, setUsers] = useState<User[]>(initial?.users ?? []);
  const [invites, setInvites] = useState<Invite[]>(initial?.invites ?? []);
  const [inviteBusy, setInviteBusy] = useState<number | null>(null);
  const [handover, setHandover] = useState<User | null>(null); // the leaver whose work is being handed over
  async function reloadInvites() {
    const d = await fetch("/api/user-invites").then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (Array.isArray(d)) setInvites(d);
  }
  async function inviteAction(inv: Invite, method: "POST" | "DELETE") {
    if (method === "DELETE" && !(await confirmDialog(`Cancel the invite to ${inv.name}? Their link will stop working.`))) return;
    setInviteBusy(inv.id);
    const res = await fetch(`/api/user-invites/${inv.id}`, { method });
    setInviteBusy(null);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { alertDialog(d.error ?? "That didn't work"); reloadInvites(); return; }
    if (Array.isArray(d)) setInvites(d);
    if (method === "POST") alertDialog(`A new invite has gone to ${inv.email}. It's valid for 7 days.`);
  }
  const [showForm, setShowForm] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [form, setForm] = useState(BLANK);
  const [perms, setPerms] = useState<Permissions>(defaultPerms());
  const [error, setError] = useState("");
  const [showInvite, setShowInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState(INVITE_BLANK);
  const [inviteError, setInviteError] = useState("");
  const [inviteSent, setInviteSent] = useState(false);
  const [inviteSending, setInviteSending] = useState(false);
  const [invitePerms, setInvitePerms] = useState<Permissions>(defaultPerms());
  const [inviteSelectedProductions, setInviteSelectedProductions] = useState<number[]>();
  const [allProductions, setAllProductions] = useState<Production[]>(initial?.productions ?? []);
  const [companies, setCompanies] = useState<Company[]>([]);
  useEffect(() => {
    fetch("/api/entities").then(r => r.json()).then(d => { if (Array.isArray(d)) setCompanies(d.filter((e: { archived: boolean }) => !e.archived)); }).catch(() => {});
  }, []);
  const [selectedProductions, setSelectedProductions] = useState<number[]>([]);
  // Client companies (BD), for linking a client login to the builds it signs off
  const [clientCos, setClientCos] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    fetch("/api/clients").then(r => (r.ok ? r.json() : [])).then(d => { if (Array.isArray(d)) setClientCos(d.map((c: { id: number; name: string }) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name))); }).catch(() => {});
  }, []);

  // Users and productions arrive with the page; fetch them here only if that failed
  useEffect(() => {
    if (initial) return;
    reload();
    fetch("/api/productions").then(r => r.json()).then(d => { if (Array.isArray(d)) setAllProductions(d); });
  }, [initial]);

  async function reload() {
    const data = await fetch("/api/users").then((r) => r.json());
    if (Array.isArray(data)) setUsers(data);
  }

  function openCreate() {
    setEditUser(null);
    setForm(BLANK);
    setPerms(defaultPerms());
    setSelectedProductions([]);
    setError("");
    setShowForm(true);
  }

  async function openEdit(u: User) {
    setEditUser(u);
    setForm({ name: u.name, email: u.email, password: "", role: u.role, color: u.color ?? "", costDayRate: u.costDayRate != null ? String(u.costDayRate) : "", homeEntityId: u.homeEntityId ? String(u.homeEntityId) : "", clientId: u.clientId ? String(u.clientId) : "" });
    setPerms(parsePerms(u.permissions));
    setError("");
    setShowForm(true);
    const ids = await fetch(`/api/users/${u.id}/productions`).then(r => r.json()).catch(() => []);
    setSelectedProductions(Array.isArray(ids) ? ids : []);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const body = { ...form, permissions: perms, color: form.color || null };
    let savedUserId: number | null = null;
    if (editUser) {
      const res = await fetch(`/api/users/${editUser.id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!res.ok) { setError((await res.json()).error ?? "Error"); return; }
      savedUserId = editUser.id;
    } else {
      const res = await fetch("/api/users", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (!res.ok) { setError((await res.json()).error ?? "Error"); return; }
      const created = await res.json();
      savedUserId = created.id;
    }

    // Sync team memberships when "Team only" is selected
    if (savedUserId && form.role !== "admin" && perms.modules.includes("productions") && !perms.allProductions) {
      const current = await fetch(`/api/users/${savedUserId}/productions`).then(r => r.json()).catch(() => []) as number[];
      const toAdd = selectedProductions.filter(id => !current.includes(id));
      const toRemove = current.filter(id => !selectedProductions.includes(id));
      await Promise.all([
        ...toAdd.map(pid => fetch(`/api/productions/${pid}/team`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: savedUserId }) })),
        ...toRemove.map(pid => fetch(`/api/productions/${pid}/team/${savedUserId}`, { method: "DELETE" })),
      ]);
    }

    setShowForm(false); setEditUser(null);
    await reload();
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviteError("");
    setInviteSending(true);
    const res = await fetch("/api/invites", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...inviteForm,
        permissions: inviteForm.role !== "admin" ? invitePerms : null,
        productionIds: inviteForm.role !== "admin" && invitePerms.modules.includes("productions") && !invitePerms.allProductions ? inviteSelectedProductions : [],
      }),
    });
    setInviteSending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setInviteError(data.error ?? "Failed to send invite");
      return;
    }
    setInviteSent(true);
    reloadInvites();
  }

  async function deleteUser(id: number) {
    if (!await confirmDialog("Delete this user? This cannot be undone.", { danger: true, confirmLabel: "Delete" })) return;
    const res = await fetch(`/api/users/${id}`, { method: "DELETE" });
    const d = await res.json().catch(() => ({}));
    // People with time logged on jobs are kept: offer to deactivate them instead
    if (res.status === 409 && d.canDeactivate) {
      // Offer the handover first, so nothing they had open is left with someone who can't sign in
      const u = users.find(x => x.id === id);
      if (u) setHandover(u);
      return;
    }
    if (!res.ok) { alertDialog(d.error ?? "Couldn't delete them"); return; }
    await reload();
  }
  async function setNewLook(id: number, on: boolean) {
    const res = await fetch(`/api/users/${id}/new-look`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) });
    if (res.ok) setUsers(us => us.map(x => (x.id === id ? { ...x, newLook: on } : x)));
  }
  async function setHomeRole(id: number, homeRole: string) {
    const res = await fetch(`/api/users/${id}/home-role`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ homeRole: homeRole || null }) });
    if (res.ok) setUsers(us => us.map(x => (x.id === id ? { ...x, homeRole: homeRole || null } : x)));
  }
  async function resetTwoStep(u: User) {
    if (!(await confirmDialog(`Reset two-step sign-in for ${u.name}? They'll be signed out everywhere and set it up again, with a new QR code, the next time they sign in. Do this only once you're sure it's them (a lost or new phone).`))) return;
    const res = await fetch(`/api/users/${u.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resetTwoStep: true }) });
    if (!res.ok) { alertDialog((await res.json().catch(() => ({}))).error ?? "That didn't work"); return; }
    await reload();
  }

  async function setDeactivated(id: number, deactivated: boolean) {
    const res = await fetch(`/api/users/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ deactivated }) });
    if (!res.ok) { alertDialog((await res.json().catch(() => ({}))).error ?? "That didn't work"); return; }
    await reload();
  }

  function toggleModule(key: string) {
    setPerms((p) => ({
      ...p,
      modules: p.modules.includes(key) ? p.modules.filter((m) => m !== key) : [...p.modules, key],
      // Unticking Apps also takes away acting in the apps and signing in to customer accounts
      ...(key === "apps" && p.modules.includes("apps") ? { appsManage: false, appsSupportSignIn: false } : {}),
      ...(key === "storage" && p.modules.includes("storage") ? { storageDelete: false } : {}),
    }));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Users</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>Manage Hub access and permissions</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setInviteForm(INVITE_BLANK); setInviteError(""); setInviteSent(false); setInvitePerms(defaultPerms()); setInviteSelectedProductions([]); setShowInvite(true); }} className="px-4 py-2 rounded font-medium text-sm border hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
            ✉ Invite User
          </button>
          <button onClick={openCreate} className="px-4 py-2 rounded font-medium text-white text-sm" style={{ backgroundColor: "var(--psg-blue)" }}>
            + Add User
          </button>
        </div>
      </div>

      <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left" style={{ borderColor: "var(--psg-card-border)" }}>
              {["Name", "Email", "Role", "Module access", "Productions", ""].map((h) => (
                <th key={h} className="px-4 py-3 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--psg-muted)" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
            {users.map((u) => {
              const p = parsePerms(u.permissions);
              const isAdmin = u.role === "admin";
              return (
                <tr key={u.id} className="hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", opacity: u.deactivatedAt ? 0.55 : 1 }}>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-2 font-medium">
                      <UserAvatar name={u.name} avatarUrl={u.avatarUrl} size={28} />
                      {u.name}
                      {u.deactivatedAt && <span className="text-[11px] px-1.5 py-0.5 rounded" style={{ backgroundColor: "rgba(248,113,113,0.15)", color: "#fca5a5" }}>Deactivated</span>}
                      {!u.deactivatedAt && (u.role === "admin" || u.role === "member") && (u.totpOnAt
                        ? <span className="text-[11px] px-1.5 py-0.5 rounded" title="Two-step sign-in is on" style={{ backgroundColor: "rgba(74,222,128,0.12)", color: "#86efac" }}>Two-step on</span>
                        : <span className="text-[11px] px-1.5 py-0.5 rounded" title="They'll be asked to set up two-step sign-in when they next open the Hub" style={{ backgroundColor: "rgba(251,191,36,0.12)", color: "#fcd34d" }}>No two-step yet</span>)}
                    </span>
                  </td>
                  <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{u.email}</td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      isAdmin ? "bg-purple-900/60 text-purple-300" :
                      u.role === "client" ? "bg-emerald-900/60 text-emerald-300" :
                      u.role === "freelancer" ? "bg-amber-900/60 text-amber-300" :
                      "bg-white/10 text-white/60"
                    }`}>
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {isAdmin ? (
                      <span className="text-xs" style={{ color: "var(--psg-muted)" }}>All (admin)</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {MODULES.filter((m) => p.modules.includes(m.key)).map((m) => (
                          <span key={m.key} className="text-xs px-1.5 py-0.5 rounded bg-blue-900/40 text-blue-300">{m.label}</span>
                        ))}
                        {p.modules.length === 0 && <span className="text-xs" style={{ color: "var(--psg-muted)" }}>None</span>}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                    {isAdmin ? "All" : p.allProductions ? "All" : "Team only"}
                    {!isAdmin && Array.isArray(p.entityIds ?? p.spaceEntityIds) && (() => {
                      const ids = (p.entityIds ?? p.spaceEntityIds)!;
                      return (
                        <div className="mt-1" style={{ color: "#fbbf24" }}>
                          Only: {ids.length ? companies.filter(c => ids.includes(c.id)).map(c => c.name).join(", ") || "—" : "no companies"}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => openEdit(u)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" }}>Edit</button>
                      <button onClick={() => setNewLook(u.id, !u.newLook)} aria-pressed={!!u.newLook} title="Turn the New look (beta) on or off for this person"
                        className="text-xs px-2 py-1 rounded whitespace-nowrap" style={u.newLook ? { color: "#000c3b", backgroundColor: "#c9d2f0" } : { color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>New look {u.newLook ? "on" : "off"}</button>
                      {(u.role === "admin" || u.role === "member") && (
                        <select aria-label={`Home role for ${u.name}`} title="Which panels the new look's Home shows them" value={u.homeRole ?? ""} onChange={e => setHomeRole(u.id, e.target.value)}
                          className="text-xs px-1 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)", border: 0 }}>
                          <option value="">Home: {u.role === "admin" ? "Director" : "PM"} (default)</option>
                          <option value="director">Home: Director</option><option value="pm">Home: PM</option><option value="office">Home: Office</option>
                        </select>
                      )}
                      <button onClick={() => setHandover(u)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>{u.deactivatedAt ? "Hand over" : "Leaving…"}</button>
                      {u.totpOnAt && !u.deactivatedAt && <button onClick={() => resetTwoStep(u)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Reset two-step</button>}
                      {u.deactivatedAt
                        ? <button onClick={() => setDeactivated(u.id, false)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Reactivate</button>
                        : <button onClick={() => deleteUser(u.id)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Delete</button>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Invited but not signed up yet */}
      {invites.length > 0 && (
        <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <div className="px-4 py-3 border-b flex items-baseline justify-between gap-3 flex-wrap" style={{ borderColor: "var(--psg-card-border)" }}>
            <h2 className="text-sm font-semibold text-white">Invited ({invites.length})</h2>
            <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Sent an invite but haven&apos;t set up their account yet. Links last 7 days.</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm" style={{ minWidth: 640 }}>
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--psg-card-border)" }}>
                  {["Name", "Email", "Role", "Invited", "Link", ""].map(h => (
                    <th key={h} className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--psg-muted)" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invites.map(inv => {
                  const days = Math.ceil((new Date(inv.expiresAt).getTime() - Date.now()) / 86400e3);
                  return (
                    <tr key={inv.id} className="border-b last:border-0" style={{ borderColor: "var(--psg-card-border)", opacity: inviteBusy === inv.id ? 0.5 : 1 }}>
                      <td className="px-4 py-3 text-white">{inv.name}</td>
                      <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{inv.email}</td>
                      <td className="px-4 py-3 capitalize" style={{ color: "var(--psg-muted)" }}>{inv.role}</td>
                      <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{new Date(inv.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</td>
                      <td className="px-4 py-3">
                        {inv.expired
                          ? <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: "rgba(248,113,113,0.12)", color: "#f87171" }}>Expired</span>
                          : <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ backgroundColor: "rgba(251,191,36,0.12)", color: "#fbbf24" }}>Waiting · {days} day{days === 1 ? "" : "s"} left</span>}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button type="button" disabled={inviteBusy !== null} onClick={() => inviteAction(inv, "POST")} className="text-xs text-blue-400 hover:underline disabled:opacity-50 mr-4">Resend</button>
                        <button type="button" disabled={inviteBusy !== null} onClick={() => inviteAction(inv, "DELETE")} className="text-xs text-red-400 hover:underline disabled:opacity-50">Cancel invite</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {handover && (
        <HandoverDialog user={handover} users={users} onClose={() => setHandover(null)}
          onDone={async msg => { setHandover(null); await reload(); alertDialog(msg); }} />
      )}

      {/* Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-full max-w-md rounded-xl shadow-2xl overflow-y-auto max-h-[90vh]" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
            <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold">{editUser ? "Edit User" : "Add User"}</h2>
              <button onClick={() => setShowForm(false)} className="text-xl leading-none" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={save} className="p-4 space-y-4">
              {error && <div className="text-sm text-red-400 rounded px-3 py-2 bg-red-900/20">{error}</div>}

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Name *</label>
                  <input required className={inp} style={inpStyle} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Email *</label>
                  <input required type="email" className={inp} style={inpStyle} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{editUser ? "New password (leave blank to keep)" : "Password *"}</label>
                  <input type="password" required={!editUser} className={inp} style={inpStyle} value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Role</label>
                  <select className={inp} style={inpStyle} value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>
                    <option value="member">Member</option>
                    <option value="admin">Admin (full access)</option>
                    <option value="client">Client</option>
                    <option value="freelancer">Freelancer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-2" style={{ color: "var(--psg-muted)" }}>Schedule colour</label>
                  <div className="flex gap-2 flex-wrap items-center">
                    {MEMBER_COLORS.map(c => (
                      <button key={c} type="button" onClick={() => setForm(f => ({ ...f, color: f.color === c ? "" : c }))}
                        className="w-7 h-7 rounded-full transition-all"
                        style={{ backgroundColor: c, outline: form.color === c ? `3px solid white` : "none", outlineOffset: 2 }} />
                    ))}
                    {form.color && !MEMBER_COLORS.includes(form.color) && (
                      <span className="w-7 h-7 rounded-full" style={{ backgroundColor: form.color, outline: "3px solid white", outlineOffset: 2 }} />
                    )}
                    {form.color && (
                      <button type="button" onClick={() => setForm(f => ({ ...f, color: "" }))} className="text-xs ml-1" style={{ color: "var(--psg-muted)" }}>Clear</button>
                    )}
                  </div>
                </div>
                <div>
                  <label htmlFor="user-home-entity" className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Home company</label>
                  <select id="user-home-entity" className="w-64 rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500"
                    style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}
                    value={form.homeEntityId} onChange={e => setForm(f => ({ ...f, homeEntityId: e.target.value }))}>
                    <option value="">— None (PSG Hub home) —</option>
                    {companies.map(c => <option key={c.id} value={c.id}>{c.name}{c.hasSpace ? " (has its own space)" : ""}</option>)}
                  </select>
                  <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>If their company has its own space, it becomes their home page and the top bar takes its colours.</p>
                </div>
                {form.role === "client" && (
                  <div>
                    <label htmlFor="user-client-co" className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Client company</label>
                    <select id="user-client-co" className="w-64 rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500"
                      style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}
                      value={form.clientId} onChange={e => setForm(f => ({ ...f, clientId: e.target.value }))}>
                      <option value="">— Not linked —</option>
                      {clientCos.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>They see this company&apos;s builds in My builds and sign off its drawings.</p>
                  </div>
                )}
                {(form.role === "admin" || form.role === "member") && (
                  <div>
                    <label htmlFor="user-day-rate" className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Cost per day (£, for job costing)</label>
                    <input id="user-day-rate" type="number" min={0} step="any" className="w-40 rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500"
                      style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" }}
                      value={form.costDayRate} onChange={e => setForm(f => ({ ...f, costDayRate: e.target.value }))} placeholder="Not set" />
                    <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>What a day of this person costs PSG. Days logged on jobs are costed at it; changing it doesn&apos;t change days already logged.</p>
                  </div>
                )}
              </div>

              <RoleTemplates role={form.role} perms={perms} onApply={(role, p) => { setForm(f => ({ ...f, role })); setPerms(p); }} />
              {/* Freelancers in a company space (15 Dec 2026): Materials & kit as well as My work */}
              {form.role === "freelancer" && (
                <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }}>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input type="checkbox" checked={!!perms.materials} onChange={e => setPerms(p => ({ ...p, materials: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                    <div>
                      <div className="text-sm font-medium">Can use Materials &amp; kit</div>
                      <div className="text-xs" style={{ color: "var(--psg-muted)" }}>In their company&apos;s space (e.g. TWS): add and change stock, book it in and out, scan out to a build, stock takes and labels. Not purchase orders.</div>
                    </div>
                  </label>
                </div>
              )}
              {form.role !== "admin" && (
                <>
                  <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Module Access</div>
                    <div className="space-y-2">
                      {MODULES.map((m) => (
                        <div key={m.key}>
                          <label className="flex items-center gap-3 cursor-pointer">
                            <input type="checkbox" checked={perms.modules.includes(m.key)} onChange={() => toggleModule(m.key)} className="w-4 h-4 rounded" />
                            <span className="text-sm">{m.label}</span>
                          </label>
                          {"note" in m && <div className="text-xs ml-7" style={{ color: "var(--psg-muted)" }}>{m.note}</div>}
                          {/* "View only" Finance (6 Dec 2026): sees it all and downloads, changes nothing */}
                          {m.key === "finance" && perms.modules.includes("finance") && (
                            <label className="flex items-start gap-3 cursor-pointer ml-7 mt-1.5">
                              <input type="checkbox" checked={!!perms.financeViewOnly} onChange={e => setPerms(p => ({ ...p, financeViewOnly: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                              <div>
                                <div className="text-sm">View only</div>
                                <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Sees all of Finance and can download, but can&apos;t add, change, approve or pay anything.</div>
                              </div>
                            </label>
                          )}
                          {/* Apps (13 Dec 2026): acting in the apps, and signing in to customer accounts to help */}
                          {m.key === "apps" && perms.modules.includes("apps") && (
                            <>
                              <label className="flex items-start gap-3 cursor-pointer ml-7 mt-1.5">
                                <input type="checkbox" checked={!!perms.appsManage} onChange={e => setPerms(p => ({ ...p, appsManage: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                                <div>
                                  <div className="text-sm">Can act in the apps</div>
                                  <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Creates customer accounts, replies to support, approves and declines, and extends trials, suspends or changes plans in x-over, Stage Door, Stagecycle and Nightrun.</div>
                                </div>
                              </label>
                              <label className="flex items-start gap-3 cursor-pointer ml-7 mt-1.5">
                                <input type="checkbox" checked={!!perms.appsSupportSignIn} onChange={e => setPerms(p => ({ ...p, appsSupportSignIn: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                                <div>
                                  <div className="text-sm">Can sign in to customer accounts when they allow it</div>
                                  <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Signs in to a customer&apos;s account to help, only while the customer has switched on &ldquo;Let PSG support sign in&rdquo;. Every visit is recorded in the app.</div>
                                </div>
                              </label>
                            </>
                          )}
                          {/* Events (19 Dec 2026): their events role decides which events and sections they see */}
                          {m.key === "events" && perms.modules.includes("events") && (
                            <label className="flex items-start gap-3 ml-7 mt-1.5">
                              <div className="flex flex-col gap-1">
                                <span className="text-sm">Events role</span>
                                {form.role === "freelancer" ? (
                                  <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Crew: sees the run sheets and site contacts of the events they&apos;re on.</span>
                                ) : (
                                  <>
                                    <select value={perms.eventsRole ?? "lead"} onChange={e => setPerms(p => ({ ...p, eventsRole: e.target.value }))} className="rounded px-2 py-1 text-sm" style={{ backgroundColor: "var(--psg-input-bg, #0b1240)", border: "1px solid var(--psg-card-border)", color: "inherit" }}>
                                      {EVENTS_ROLES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
                                    </select>
                                    <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Directors and Finance see every event; everyone else sees the events whose team they&apos;re on.</span>
                                  </>
                                )}
                              </div>
                            </label>
                          )}
                          {/* Storage (15 Dec 2026): deleting items, otherwise admins only */}
                          {m.key === "storage" && perms.modules.includes("storage") && form.role === "member" && (
                            <label className="flex items-start gap-3 cursor-pointer ml-7 mt-1.5">
                              <input type="checkbox" checked={!!perms.storageDelete} onChange={e => setPerms(p => ({ ...p, storageDelete: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                              <div>
                                <div className="text-sm">Can delete storage items</div>
                                <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Deletes items from a storage booking. They come off the booking, the labels and the in-and-out log, and can&apos;t be got back.</div>
                              </div>
                            </label>
                          )}
                          {/* Projections (12 Dec 2026): the company projections, and pay in their staff plan */}
                          {m.key === "finance" && perms.modules.includes("finance") && (
                            <label className="flex items-start gap-3 cursor-pointer ml-7 mt-1.5">
                              <input type="checkbox" checked={!!perms.projections} onChange={e => setPerms(p => ({ ...p, projections: e.target.checked, seeSalaries: e.target.checked ? p.seeSalaries : false }))} className="w-4 h-4 rounded mt-0.5" />
                              <div>
                                <div className="text-sm">Projections</div>
                                <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Sees and changes the company projections and purchase tests (Finance › Projections).</div>
                              </div>
                            </label>
                          )}
                          {m.key === "finance" && perms.modules.includes("finance") && perms.projections && (
                            <label className="flex items-start gap-3 cursor-pointer ml-14 mt-1.5">
                              <input type="checkbox" checked={!!perms.seeSalaries} onChange={e => setPerms(p => ({ ...p, seeSalaries: e.target.checked }))} className="w-4 h-4 rounded mt-0.5" />
                              <div>
                                <div className="text-sm">See salaries</div>
                                <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Sees each person&apos;s pay in the projections&apos; staff plan. Without it, only the totals.</div>
                              </div>
                            </label>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {perms.modules.includes("productions") && form.role !== "admin" && (
                    <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }}>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Visible Sections</div>
                      <div className="text-xs mb-2" style={{ color: "var(--psg-muted)" }}>Untick to hide a section from this user</div>
                      <div className="grid grid-cols-2 gap-1">
                        {PROD_SECTIONS.map(s => {
                          const defaultHidden = DEFAULT_HIDDEN_BY_ROLE[form.role] ?? [];
                          const hidden = perms.hiddenSections ?? defaultHidden;
                          const isHidden = hidden.includes(s.key);
                          return (
                            <label key={s.key} className="flex items-center gap-2 cursor-pointer py-1">
                              <input type="checkbox" className="w-4 h-4 rounded" checked={!isHidden}
                                onChange={() => {
                                  const current = perms.hiddenSections ?? DEFAULT_HIDDEN_BY_ROLE[form.role] ?? [];
                                  const next = isHidden ? current.filter(x => x !== s.key) : [...current, s.key];
                                  setPerms(p => ({ ...p, hiddenSections: next }));
                                }} />
                              <span className="text-sm">{s.label}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <SpaceAccessPicker perms={perms} setPerms={setPerms} companies={companies} name="spaceAccess" />
                  {perms.modules.includes("productions") && (
                    <div className="border-t pt-4" style={{ borderColor: "var(--psg-card-border)" }}>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Production Access</div>
                      <div className="space-y-2">
                        <label className="flex items-center gap-3 cursor-pointer">
                          <input type="radio" name="prodAccess" checked={perms.allProductions} onChange={() => setPerms((p) => ({ ...p, allProductions: true }))} className="w-4 h-4" />
                          <div>
                            <div className="text-sm font-medium">All productions</div>
                            <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Can see every production in the Hub</div>
                          </div>
                        </label>
                        <label className="flex items-center gap-3 cursor-pointer">
                          <input type="radio" name="prodAccess" checked={!perms.allProductions} onChange={() => setPerms((p) => ({ ...p, allProductions: false }))} className="w-4 h-4" />
                          <div>
                            <div className="text-sm font-medium">Team only</div>
                            <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Only sees productions they&apos;re added to as a team member</div>
                          </div>
                        </label>
                        {form.role === "member" && (
                          <label className="flex items-center gap-3 cursor-pointer pt-2">
                            <input type="checkbox" checked={!!perms.editProductions} onChange={e => setPerms(p => ({ ...p, editProductions: e.target.checked }))} className="w-4 h-4" />
                            <div>
                              <div className="text-sm font-medium">Can edit production settings</div>
                              <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Edit and archive the productions they can see (name, dates, venue…). Only admins can delete one.</div>
                            </div>
                          </label>
                        )}
                      </div>
                      {!perms.allProductions && allProductions.length > 0 && (
                        <div className="mt-3 rounded-lg border max-h-48 overflow-y-auto" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
                          {allProductions.map(p => (
                            <label key={p.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-white/5 border-b last:border-b-0" style={{ borderColor: "var(--psg-card-border)" }}>
                              <input
                                type="checkbox"
                                className="w-4 h-4 rounded shrink-0"
                                checked={selectedProductions.includes(p.id)}
                                onChange={() => setSelectedProductions(s => s.includes(p.id) ? s.filter(x => x !== p.id) : [...s, p.id])}
                              />
                              <span className="text-sm truncate">{p.name}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded text-sm" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.08)" }}>Cancel</button>
                <button type="submit" className="px-4 py-2 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{editUser ? "Save Changes" : "Create User"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite modal */}
      {showInvite && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="rounded-xl shadow-2xl w-full max-w-md border overflow-y-auto max-h-[90vh]" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold text-white">Invite User</h2>
              <button onClick={() => setShowInvite(false)} className="text-xl leading-none hover:text-white transition-colors" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <div className="px-5 py-4">
              {inviteSent ? (
                <div className="text-center py-4 space-y-2">
                  <p className="text-2xl">✉️</p>
                  <p className="font-semibold text-white">Invitation sent!</p>
                  <p className="text-sm" style={{ color: "var(--psg-muted)" }}>An email has been sent to {inviteForm.email} with a link to set their password.</p>
                  <button onClick={() => setShowInvite(false)} className="mt-4 px-4 py-2 rounded text-sm text-white" style={{ backgroundColor: "var(--psg-blue)" }}>Done</button>
                </div>
              ) : (
                <form onSubmit={sendInvite} className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Name *</label>
                    <input required className={inp} style={inpStyle} value={inviteForm.name} onChange={e => setInviteForm(f => ({ ...f, name: e.target.value }))} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Email *</label>
                    <input required type="email" className={inp} style={inpStyle} value={inviteForm.email} onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))} />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Role</label>
                    <select className={inp} style={inpStyle} value={inviteForm.role} onChange={e => {
                      setInviteForm(f => ({ ...f, role: e.target.value }));
                      setInvitePerms(defaultPerms());
                      setInviteSelectedProductions([]);
                    }}>
                      <option value="member">Member</option>
                      <option value="admin">Admin (full access)</option>
                      <option value="client">Client</option>
                      <option value="freelancer">Freelancer</option>
                    </select>
                  </div>
                  {inviteForm.role === "client" ? (
                    <div>
                      <label htmlFor="inv-client" className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Client company</label>
                      <select id="inv-client" className={inp} style={inpStyle} value={inviteForm.clientId} onChange={e => setInviteForm(f => ({ ...f, clientId: e.target.value }))}>
                        <option value="">— Link later —</option>{clientCos.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                      <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>They&apos;ll see this company&apos;s builds and sign off its drawings as soon as they set their password.</p>
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="inv-home" className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Home company</label>
                      <select id="inv-home" className={inp} style={inpStyle} value={inviteForm.homeEntityId} onChange={e => setInviteForm(f => ({ ...f, homeEntityId: e.target.value }))}>
                        <option value="">— None (PSG Hub home) —</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}{c.hasSpace ? " (has its own space)" : ""}</option>)}
                      </select>
                      <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>If their company has its own space (e.g. TWS), they land there when they sign in.</p>
                    </div>
                  )}

                  <RoleTemplates role={inviteForm.role} perms={invitePerms} onApply={(role, p) => { setInviteForm(f => ({ ...f, role })); setInvitePerms(p); }} />
                  {inviteForm.role !== "admin" && (
                    <>
                      <div className="border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
                        <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "var(--psg-muted)" }}>Module Access</div>
                        <div className="grid grid-cols-2 gap-1">
                          {MODULES.map((m) => (
                            <label key={m.key} className="flex items-center gap-2 cursor-pointer py-1" title={"note" in m ? m.note : undefined}>
                              <input type="checkbox" className="w-4 h-4 rounded" checked={invitePerms.modules.includes(m.key)}
                                onChange={() => setInvitePerms(p => ({ ...p, modules: p.modules.includes(m.key) ? p.modules.filter(x => x !== m.key) : [...p.modules, m.key] }))} />
                              <span className="text-sm">{m.label}</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      {invitePerms.modules.includes("productions") && (
                        <>
                          <div className="border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
                            <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "var(--psg-muted)" }}>Visible Sections</div>
                            <div className="grid grid-cols-2 gap-1">
                              {PROD_SECTIONS.map(s => {
                                const defaultHidden = DEFAULT_HIDDEN_BY_ROLE[inviteForm.role] ?? [];
                                const hidden = invitePerms.hiddenSections ?? defaultHidden;
                                const isHidden = hidden.includes(s.key);
                                return (
                                  <label key={s.key} className="flex items-center gap-2 cursor-pointer py-1">
                                    <input type="checkbox" className="w-4 h-4 rounded" checked={!isHidden}
                                      onChange={() => {
                                        const current = invitePerms.hiddenSections ?? DEFAULT_HIDDEN_BY_ROLE[inviteForm.role] ?? [];
                                        const next = isHidden ? current.filter(x => x !== s.key) : [...current, s.key];
                                        setInvitePerms(p => ({ ...p, hiddenSections: next }));
                                      }} />
                                    <span className="text-sm">{s.label}</span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>

                          <SpaceAccessPicker perms={invitePerms} setPerms={setInvitePerms} companies={companies} name="inviteSpaceAccess" />
                          <div className="border-t pt-3" style={{ borderColor: "var(--psg-card-border)" }}>
                            <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "var(--psg-muted)" }}>Production Access</div>
                            <div className="space-y-2 mb-2">
                              <label className="flex items-center gap-3 cursor-pointer">
                                <input type="radio" name="inviteProdAccess" checked={invitePerms.allProductions} onChange={() => setInvitePerms(p => ({ ...p, allProductions: true }))} className="w-4 h-4" />
                                <div><div className="text-sm font-medium">All productions</div></div>
                              </label>
                              <label className="flex items-center gap-3 cursor-pointer">
                                <input type="radio" name="inviteProdAccess" checked={!invitePerms.allProductions} onChange={() => setInvitePerms(p => ({ ...p, allProductions: false }))} className="w-4 h-4" />
                                <div><div className="text-sm font-medium">Team only</div></div>
                              </label>
                            </div>
                            {!invitePerms.allProductions && allProductions.length > 0 && (
                              <div className="rounded-lg border max-h-40 overflow-y-auto" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
                                {allProductions.map(p => (
                                  <label key={p.id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-white/5 border-b last:border-b-0" style={{ borderColor: "var(--psg-card-border)" }}>
                                    <input type="checkbox" className="w-4 h-4 rounded shrink-0"
                                      checked={(inviteSelectedProductions ?? []).includes(p.id)}
                                      onChange={() => setInviteSelectedProductions(s => (s ?? []).includes(p.id) ? (s ?? []).filter(x => x !== p.id) : [...(s ?? []), p.id])} />
                                    <span className="text-sm truncate">{p.name}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {inviteError && <p className="text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded px-3 py-2">{inviteError}</p>}
                  <div className="flex gap-3 pt-2">
                    <button type="submit" disabled={inviteSending} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
                      {inviteSending ? "Sending…" : "Send Invitation"}
                    </button>
                    <button type="button" onClick={() => setShowInvite(false)} className="border px-4 py-2 rounded text-sm hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
