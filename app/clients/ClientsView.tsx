"use client";
// Clients (13 Dec 2026): every client company, with search, the target-accounts filter, add and edit.
// Each client's own page (contacts, deals, invoices) is still /bd/clients/[id].
import { useEffect, useState } from "react";
import ClientsList from "@/app/bd/ClientsList";
import { AddClientModal, EditClientModal } from "@/app/bd/ClientModals";
import { BLANK_CLIENT, inpStyle, type Client } from "@/app/bd/bdTypes";

export default function ClientsView({ initial }: { initial: Client[] | null }) {
  const [clients, setClients] = useState<Client[]>(initial ?? []);
  const [loaded, setLoaded] = useState(!!initial);
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const [targetsOnly, setTargetsOnly] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [clientForm, setClientForm] = useState(BLANK_CLIENT);
  const [editing, setEditing] = useState<Client | null>(null);
  const [editForm, setEditForm] = useState(BLANK_CLIENT);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!tick && initial) return;
    let live = true;
    fetch("/api/clients", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(j => { if (!live) return; if (Array.isArray(j)) setClients(j); else setErr("Couldn't load the clients"); setLoaded(true); }).catch(() => { if (live) { setErr("Couldn't load the clients"); setLoaded(true); } });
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

  const t = q.trim().toLowerCase();
  const shown = t ? clients.filter(c => [c.name, c.billingName, c.billingEmail, c.accountRef, c.companyNumber].some(v => v?.toLowerCase().includes(t))) : clients;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Clients</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>{clients.length} client{clients.length === 1 ? "" : "s"} · {clients.filter(c => c.targetAccount).length} target account{clients.filter(c => c.targetAccount).length === 1 ? "" : "s"}</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90" style={{ backgroundColor: "var(--psg-blue)" }}>+ Client</button>
      </div>
      <input aria-label="Search clients" value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, billing name, email, Sage code or company number"
        className="w-full max-w-md rounded px-3 py-2 text-sm text-white border" style={inpStyle} />
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      {!loaded ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</p>
        : !shown.length ? <p className="text-sm" style={{ color: "var(--psg-muted)" }}>{t ? "No clients match." : "No clients yet."}</p>
        : <ClientsList clients={shown} targetsOnly={targetsOnly} setTargetsOnly={setTargetsOnly} setEditingClient={setEditing} setEditClientForm={setEditForm} />}
      {editing && <EditClientModal editClientForm={editForm} setEditClientForm={setEditForm} saveEditClient={saveEdit} setEditingClient={setEditing} />}
      {showAdd && <AddClientModal clientForm={clientForm} setClientForm={setClientForm} saveClient={saveClient} setShowClientForm={setShowAdd} />}
    </div>
  );
}
