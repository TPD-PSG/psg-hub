"use client";
// Clients (13 Dec 2026): every client company. Search, filters (owes money, overdue, missing details, targets,
// archived), sorting, add and edit; each row opens the client's page.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ClientsList, { editFormOf, type ClientFigures } from "@/app/bd/ClientsList";
import { AddClientModal, EditClientModal } from "@/app/bd/ClientModals";
import { BLANK_CLIENT, inpStyle, type Client } from "@/app/bd/bdTypes";
import { fmtMoney } from "@/lib/format";

type Filter = "all" | "owes" | "overdue" | "overlimit" | "missing" | "targets" | "archived";
type Sort = "name" | "owed" | "sales" | "latest" | "slowest";

export default function ClientsView({ initial }: { initial: Client[] | null }) {
  const [clients, setClients] = useState<Client[]>(initial ?? []);
  const [loaded, setLoaded] = useState(!!initial);
  const [figs, setFigs] = useState<{ finance: boolean; canCredit?: boolean; rows: ClientFigures[]; fyStart: string } | null>(null);
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [showAdd, setShowAdd] = useState(false);
  const [clientForm, setClientForm] = useState(BLANK_CLIENT);
  const [editing, setEditing] = useState<Client | null>(null);
  const [editForm, setEditForm] = useState(BLANK_CLIENT);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    if (tick || !initial) fetch("/api/clients?all=1", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (!live) return; if (Array.isArray(j)) setClients(j); else setErr("Couldn't load the clients"); setLoaded(true); }).catch(() => { if (live) { setErr("Couldn't load the clients"); setLoaded(true); } });
    fetch("/api/clients/summary", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (live && j?.rows) setFigs(j); }).catch(() => {});
    return () => { live = false; };
  }, [tick, initial]);
  const reload = () => setTick(t => t + 1);

  async function saveClient(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/clients", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clientForm) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error ?? "Couldn't add the client"); return; }
    setShowAdd(false); setClientForm(BLANK_CLIENT); setErr(""); reload();
  }
  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const r = await fetch(`/api/clients/${editing.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editForm) });
    if (!r.ok) { setErr((await r.json().catch(() => ({}))).error ?? "Couldn't save the client"); return; }
    setEditing(null); setErr(""); reload();
  }

  const figures = useMemo(() => new Map((figs?.rows ?? []).map(r => [r.id, r])), [figs]);
  const finance = !!figs?.finance;
  const t = q.trim().toLowerCase();
  const live = clients.filter(c => !c.archivedAt);
  const count = (fn: (c: Client) => boolean) => live.filter(fn).length;
  const owes = (c: Client) => (figures.get(c.id)?.owed ?? 0) > 0.004;
  const overdue = (c: Client) => (figures.get(c.id)?.overdue ?? 0) > 0.004;
  const missing = (c: Client) => !!figures.get(c.id)?.missing.length;
  const overLimit = (c: Client) => !!figures.get(c.id)?.overLimit;
  const shown = clients
    .filter(c => (filter === "archived" ? !!c.archivedAt : !c.archivedAt))
    .filter(c => filter === "owes" ? owes(c) : filter === "overdue" ? overdue(c) : filter === "overlimit" ? overLimit(c) : filter === "missing" ? missing(c) : filter === "targets" ? !!c.targetAccount : true)
    .filter(c => !t || [c.name, c.billingName, c.billingEmail, c.accountRef, c.companyNumber].some(v => v?.toLowerCase().includes(t)))
    .sort((a, b) => {
      const fa = figures.get(a.id), fb = figures.get(b.id);
      // Slowest payers first (14 Dec 2026): most days late on average, then most days to pay; never paid last
      if (sort === "slowest") return ((fb?.avgDaysLate ?? -1) - (fa?.avgDaysLate ?? -1)) || ((fb?.avgDaysToPay ?? -1) - (fa?.avgDaysToPay ?? -1)) || a.name.localeCompare(b.name);
      if (sort === "owed") return (fb?.owed ?? 0) - (fa?.owed ?? 0) || a.name.localeCompare(b.name);
      if (sort === "sales") return (fb?.salesThisYear ?? 0) - (fa?.salesThisYear ?? 0) || a.name.localeCompare(b.name);
      if (sort === "latest") return (fb?.last?.date ?? "").localeCompare(fa?.last?.date ?? "") || a.name.localeCompare(b.name);
      return Number(!!b.targetAccount) - Number(!!a.targetAccount) || a.name.localeCompare(b.name);
    });
  const totalOwed = live.reduce((n, c) => n + (figures.get(c.id)?.owed ?? 0), 0);
  const totalOver = live.reduce((n, c) => n + (figures.get(c.id)?.overdue ?? 0), 0);

  const chips: [Filter, string, boolean][] = [
    ["all", `All (${live.length})`, true],
    ["owes", `Owes money (${count(owes)})`, finance],
    ["overdue", `Overdue (${count(overdue)})`, finance],
    ["overlimit", `Over credit limit (${count(overLimit)})`, !!figs && count(overLimit) > 0],
    ["missing", `Missing details (${count(missing)})`, !!figs],
    ["targets", `Target accounts (${count(c => !!c.targetAccount)})`, true],
    ["archived", `Archived (${clients.length - live.length})`, true],
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Clients</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>
            {live.length} client{live.length === 1 ? "" : "s"}{finance ? ` · ${fmtMoney(totalOwed)} owed${totalOver > 0.004 ? `, ${fmtMoney(totalOver)} overdue` : ""}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <a href={`/api/clients/export${filter === "archived" ? "?archived=1" : ""}`} className="px-4 py-2 rounded text-sm border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Download CSV</a>
          <Link href="/clients/tidy" className="px-4 py-2 rounded text-sm border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Tidy up</Link>
          <button onClick={() => setShowAdd(true)} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>+ Client</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Search clients" value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, billing name, email, Sage code, company number"
          className="w-full sm:w-96 rounded px-3 py-2 text-sm text-white border" style={inpStyle} />
        <label className="text-xs flex items-center gap-2" style={{ color: "var(--psg-muted)" }}>Sort
          <select value={sort} onChange={e => setSort(e.target.value as Sort)} className="rounded px-2 py-1.5 text-sm text-white border" style={inpStyle}>
            <option value="name">Name (targets first)</option>
            {finance && <option value="owed">Most owed</option>}
            {finance && <option value="slowest">Slowest payers</option>}
            {finance && <option value="sales">Biggest this year</option>}
            <option value="latest">Most recent work</option>
          </select>
        </label>
      </div>
      <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
        {chips.filter(([, , on]) => on).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className="px-3 py-1 rounded-full text-xs border"
            style={filter === k ? { backgroundColor: "var(--psg-blue)", borderColor: "var(--psg-blue)", color: "#fff" } : { borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{label}</button>
        ))}
      </div>
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {!loaded ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>
        : !shown.length ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{t || filter !== "all" ? "No clients match." : "No clients yet."}</p>
        : <ClientsList clients={shown} figures={figures} finance={finance} onEdit={c => { setEditing(c); setEditForm(editFormOf(c)); }} />}
      {finance && <p className="text-xs" style={{ color: "var(--psg-muted)" }}>Sales are invoiced net of VAT, less credit notes, in the financial year from 1 April.</p>}
      {editing && <EditClientModal editClientForm={editForm} setEditClientForm={setEditForm} saveEditClient={saveEdit} setEditingClient={setEditing} showCredit={!!figs?.canCredit} />}
      {showAdd && <AddClientModal clientForm={clientForm} setClientForm={setClientForm} saveClient={saveClient} setShowClientForm={setShowAdd} />}
    </div>
  );
}
