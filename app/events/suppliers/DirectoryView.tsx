"use client";

// Events › Suppliers (stage 2.1): the events supplier directory. It's the Hub's one supplier register, with an
// events status, what they supply for events and their certificates. Ratings come from close-downs and wrap-ups.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { CERT_KINDS, SUPPLIER_STATUSES } from "@/lib/eventsCore";
import { inputStyle, money } from "../eventUi";
import { SupplierPicker, type Picked } from "../SupplierPicker";

type Cert = { id: number; kind: string; reference: string | null; receivedAt: string | null; expiresAt: string | null; windLimitMph: number | null; notes: string | null };
type Supplier = {
  id: number; name: string; category: string; status: string; what: string | null; contactName: string | null; email: string | null; phone: string | null;
  insurance: { cover: string | null; expiresAt: string | null }; certificates: Cert[]; rating: number | null; ratings: number; events: number;
  certs: { label: string; tone: "good" | "warn" | "bad" | null };
  past?: { eventId: number; event: string; liveStart: string | null; what: string; amount: number | null }[];
};
export type Directory = { suppliers: Supplier[]; canEdit: boolean };

const statusOf = (k: string) => SUPPLIER_STATUSES.find(s => s.key === k);
const day = (v: string | null) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "–");

export default function DirectoryView({ initial }: { initial: Directory }) {
  const [list, setList] = useState(initial.suppliers);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = list.filter(s => filter === "all" || s.status === filter || (filter === "certs" && s.certs.tone === "bad"));
  const replace = (s: Supplier) => setList(l => (l.some(x => x.id === s.id) ? l.map(x => (x.id === s.id ? s : x)) : [...l, s].sort((a, b) => a.name.localeCompare(b.name))));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col gap-1">
          <Link href="/events" className="nl-focus text-sm" style={{ color: "var(--nl-text-muted)" }}>← Events</Link>
          <h1 className="m-0" style={{ fontSize: 28, fontWeight: 800 }}>Suppliers</h1>
          <p className="m-0 text-sm" style={{ color: "var(--nl-text-muted)" }}>Every events supplier: ratings, certificates and past events. The same suppliers as the rest of the Hub.</p>
        </div>
        {initial.canEdit && <div className="ml-auto"><Button icon={Plus} onClick={() => setAdding(true)}>Add supplier</Button></div>}
      </div>
      <Panel title="Suppliers" pad={false}>
        <div className="flex flex-wrap gap-2 px-4 pt-3">
          <select aria-label="Filter" style={{ ...inputStyle, width: "auto" }} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All</option>
            {SUPPLIER_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
            <option value="certs">Certificates missing or expired</option>
          </select>
        </div>
        {!shown.length ? <p className="text-sm px-4 py-4 m-0" style={{ color: "var(--nl-text-muted)" }}>{list.length ? "None match." : "No events suppliers yet. Add one from the Hub's supplier list, or a new one."}</p> : (
          <div style={{ overflowX: "auto" }}>
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left">{["Supplier", "What", "Rating", "Certificates", "Events", "Status"].map(h => <th key={h} className="py-2 px-4 font-normal">{h}</th>)}</tr></thead>
              <tbody>
                {shown.map(s => (
                  <tr key={s.id} style={{ borderTop: "1px solid var(--nl-border)" }}>
                    <td className="py-2 px-4"><button type="button" className="nl-focus text-left font-semibold" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer" }} onClick={() => setOpen(s.id)}>{s.name}</button></td>
                    <td className="py-2 px-4">{s.what ?? "–"}</td>
                    <td className="py-2 px-4 tabular-nums">{s.rating != null ? s.rating.toFixed(1) : "–"}</td>
                    <td className="py-2 px-4"><Chip tone={s.certs.tone ?? undefined}>{s.certs.label}</Chip></td>
                    <td className="py-2 px-4 tabular-nums">{s.events}</td>
                    <td className="py-2 px-4"><Chip tone={(statusOf(s.status)?.tone ?? undefined) as "good" | "warn" | "bad" | undefined}>{statusOf(s.status)?.label ?? s.status}</Chip></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs m-0 px-4 py-3" style={{ color: "var(--nl-text-muted)" }}>Ratings come from each show&apos;s close-down and event wrap-up. Public liability is the supplier&apos;s own record; Finance keep its Sage and bank details.</p>
      </Panel>
      {adding && <AddSupplier onClose={() => setAdding(false)} onAdded={s => { replace(s); setAdding(false); setOpen(s.id); }} />}
      {open && <SupplierModal id={open} canEdit={initial.canEdit} onClose={() => setOpen(null)} onChanged={replace} onRemoved={id => { setList(l => l.filter(x => x.id !== id)); setOpen(null); }} />}
    </div>
  );
}

function AddSupplier({ onClose, onAdded }: { onClose: () => void; onAdded: (s: Supplier) => void }) {
  const [sup, setSup] = useState<Picked | null>(null);
  const [f, setF] = useState({ what: "", status: "approved", contactName: "", email: "", phone: "", category: "contractor" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!sup) return setError("Choose a supplier, or type a new one's name");
    setBusy(true); setError("");
    const r = await fetch("/api/event-records/suppliers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sup.supplierId ? { supplierId: sup.supplierId, what: f.what, status: f.status } : { name: sup.supplierName, ...f }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(d.error ?? "That didn't save");
    onAdded(d);
  }
  return (
    <Modal title="Add a supplier" onClose={onClose}>
      <form onSubmit={save} className="nl-scope flex flex-col gap-3">
        <SupplierPicker value={sup} onChange={setSup} />
        <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">What they supply for events<input style={inputStyle} value={f.what} onChange={e => setF({ ...f, what: e.target.value })} placeholder="Stages, structures" /></label>
          <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{SUPPLIER_STATUSES.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        </div>
        {sup && !sup.supplierId && (
          <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <label className="flex flex-col text-xs gap-1">Contact<input style={inputStyle} value={f.contactName} onChange={e => setF({ ...f, contactName: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">Email<input type="email" style={inputStyle} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">Phone<input style={inputStyle} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
          </div>
        )}
        {sup && !sup.supplierId && <p className="text-xs m-0" style={{ color: "var(--nl-text-muted)" }}>A new supplier goes into the Hub&apos;s supplier list; Finance add its Sage and bank details.</p>}
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add"}</Button></div>
      </form>
    </Modal>
  );
}

function SupplierModal({ id, canEdit, onClose, onChanged, onRemoved }: { id: number; canEdit: boolean; onClose: () => void; onChanged: (s: Supplier) => void; onRemoved: (id: number) => void }) {
  const [s, setS] = useState<Supplier | null>(null);
  const [error, setError] = useState("");
  const [cert, setCert] = useState<Partial<Cert> & { kind: string } | null>(null);
  const base = `/api/event-records/suppliers/${id}`;
  const reload = () => fetch(base).then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) { setS(d); onChanged(d); } else setError(d.error ?? "Couldn't load it"); }).catch(() => setError("Couldn't load it"));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once when it opens
  useEffect(() => { void reload(); }, [base]);
  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setError(d.error ?? "That didn't save"); return null; }
    return d;
  }
  return (
    <Modal title={s?.name ?? "Supplier"} onClose={onClose}>
      <div className="nl-scope flex flex-col gap-3">
        {!s && !error && <p className="text-sm m-0">Loading…</p>}
        {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
        {s && (
          <>
            <div className="grid gap-2" style={{ gridTemplateColumns: "2fr 1fr" }}>
              <label className="flex flex-col text-xs gap-1">What they supply for events<input style={inputStyle} disabled={!canEdit} defaultValue={s.what ?? ""} onBlur={async e => { if (e.target.value !== (s.what ?? "")) { const d = await send(base, "PUT", { what: e.target.value }); if (d) { setS(d); onChanged(d); } } }} /></label>
              <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} disabled={!canEdit} value={s.status} onChange={async e => { const d = await send(base, "PUT", { status: e.target.value }); if (d) { setS(d); onChanged(d); } }}>{SUPPLIER_STATUSES.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
            </div>
            <p className="text-sm m-0" style={{ color: "var(--nl-text-muted)" }}>{[s.contactName, s.email, s.phone].filter(Boolean).join(" · ") || "No contact details yet"} · rating {s.rating != null ? `${s.rating.toFixed(1)} from ${s.ratings}` : "none yet"}</p>
            <section className="flex flex-col gap-1">
              <h3 className="nl-caps m-0">Certificates</h3>
              <div className="flex items-center gap-2 text-sm py-1" style={{ borderTop: "1px solid var(--nl-border)" }}>
                <span className="flex-1">Public liability{s.insurance.cover ? ` · ${s.insurance.cover}` : ""} <span style={{ color: "var(--nl-text-muted)" }}>(the supplier&apos;s record)</span></span>
                <span>{s.insurance.expiresAt ? `to ${day(s.insurance.expiresAt)}` : "no date"}</span>
              </div>
              {s.certificates.map(c => (
                <div key={c.id} className="flex items-center gap-2 text-sm py-1" style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <span className="flex-1">{c.kind}{c.reference ? ` · ${c.reference}` : ""}{c.windLimitMph ? ` · wind limit ${c.windLimitMph} mph` : ""}</span>
                  {!c.receivedAt ? <Chip tone="bad">Missing</Chip> : c.expiresAt ? <span>to {day(c.expiresAt)}</span> : <Chip tone="good">In</Chip>}
                  {canEdit && <Button kind="outline" onClick={() => setCert({ ...c })}>Edit</Button>}
                </div>
              ))}
              {canEdit && <div><Button kind="outline" icon={Plus} onClick={() => setCert({ kind: "" })}>Add certificate</Button></div>}
            </section>
            {cert && canEdit && (
              <form className="flex flex-col gap-2 p-3" style={{ border: "1px solid var(--nl-border)", borderRadius: 8 }} onSubmit={async e => {
                e.preventDefault();
                const body = { kind: cert.kind, reference: cert.reference ?? "", receivedAt: cert.receivedAt ?? null, expiresAt: cert.expiresAt ?? null, windLimitMph: cert.windLimitMph ?? null };
                if (await send(cert.id ? `${base}/certificates/${cert.id}` : `${base}/certificates`, cert.id ? "PUT" : "POST", body)) { setCert(null); void reload(); }
              }}>
                <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
                  <label className="flex flex-col text-xs gap-1">Certificate<input list="cert-kinds" style={inputStyle} value={cert.kind} onChange={e => setCert({ ...cert, kind: e.target.value })} required /><datalist id="cert-kinds">{CERT_KINDS.filter(k => k !== "Public liability").map(k => <option key={k} value={k} />)}</datalist></label>
                  <label className="flex flex-col text-xs gap-1">Reference<input style={inputStyle} value={cert.reference ?? ""} onChange={e => setCert({ ...cert, reference: e.target.value })} /></label>
                  <label className="flex flex-col text-xs gap-1">Received (empty: still to come)<input type="date" style={inputStyle} value={cert.receivedAt?.slice(0, 10) ?? ""} onChange={e => setCert({ ...cert, receivedAt: e.target.value || null })} /></label>
                  <label className="flex flex-col text-xs gap-1">Expires<input type="date" style={inputStyle} value={cert.expiresAt?.slice(0, 10) ?? ""} onChange={e => setCert({ ...cert, expiresAt: e.target.value || null })} /></label>
                  {/wind/i.test(cert.kind) && <label className="flex flex-col text-xs gap-1">Wind limit (mph gusts)<input type="number" min={1} style={inputStyle} value={cert.windLimitMph ?? ""} onChange={e => setCert({ ...cert, windLimitMph: e.target.value ? Number(e.target.value) : null })} /></label>}
                </div>
                <div className="flex gap-2 justify-end">
                  {cert.id && <Button kind="outline" onClick={async () => { if (await send(`${base}/certificates/${cert.id}`, "DELETE")) { setCert(null); void reload(); } }}>Remove</Button>}
                  <Button kind="outline" onClick={() => setCert(null)}>Cancel</Button><Button type="submit">Save certificate</Button>
                </div>
              </form>
            )}
            {!!s.past?.length && (
              <section className="flex flex-col gap-1">
                <h3 className="nl-caps m-0">Past events</h3>
                {s.past.map((p, i) => <Link key={i} href={`/events/${p.eventId}?section=suppliers`} className="nl-focus text-sm flex gap-2" style={{ color: "var(--nl-text)" }}><span className="flex-1">{p.event} · {p.what}</span><span>{money(p.amount)}</span></Link>)}
              </section>
            )}
            <div className="flex gap-2 justify-end">
              {canEdit && <Button kind="outline" onClick={async () => { if (confirm(`Take ${s.name} off the events list? It stays in the Hub's supplier list.`) && await send(base, "PUT", { status: null })) onRemoved(s.id); }}>Take off the events list</Button>}
              <Button kind="outline" onClick={onClose}>Close</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
