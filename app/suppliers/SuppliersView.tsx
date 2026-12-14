"use client";

import WorkshopMaterials from "./WorkshopMaterials"; // 14 Dec 2026
import GoogleHotelSearch from "@/components/GoogleHotelSearch"; // find a supplier on Google, 14 Dec 2026
import type { PlaceHotel } from "@/lib/googlePlacesCore";
import { MATERIAL_TYPES, materialLabel, materialTypesOf } from "@/lib/workshopMaterialsCore";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import NominalSelect from "@/components/NominalSelect";
import SupplierImport from "./SupplierImport";
import SupplierBankForm from "../finance/SupplierBankForm";
import { canEditSuppliers, financeLevel } from "@/lib/permissions";
import Link from "next/link";
import { lookAlikes } from "@/lib/supplierName";
import { insuranceState } from "@/lib/supplierInsurance";
import CompanyLookup from "@/components/CompanyLookup";

export type Supplier = {
  id: number; name: string; category: string;
  contactName: string | null; email: string | null; phone: string | null;
  website: string | null; address: string | null; notes: string | null;
  materialTypes?: string | null; deliveryNote?: string | null; // workshop materials (14 Dec 2026)
  paymentTermsDays?: number | string | null; // days; a string while typed in the form
  defaultNominal?: string | null; // Sage nominal code their invoices start with (7 Dec 2026)
  twsDefaultNominal?: string | null; // the same in TWS's own Sage (13 Dec 2026)
  accountRef?: string | null; // Sage 50 account code (set by Finance or the Sage import)
  companyNumber?: string | null; // Companies House number (13 Dec 2026)
  // Public liability insurance (12 Dec 2026): Stage Door warns when a contractor's has run out
  insuranceProvider?: string | null; insurancePolicyNo?: string | null; insuranceCover?: string | null; insuranceExpiry?: string | null;
  preferred?: boolean; // ★ the ones to use first (14 Dec 2026)
};

const CATEGORIES = [
  { key: "all", label: "All" },
  { key: "venue", label: "Venues" },
  { key: "contractor", label: "Contractors" },
  { key: "freelancer", label: "Freelancers" }, // 10 Dec 2026
  { key: "equipment", label: "Equipment" },
  { key: "transport", label: "Transport" },
  { key: "catering", label: "Catering" },
  { key: "marketing", label: "Marketing" },
  { key: "legal", label: "Legal" },
  { key: "insurance", label: "Insurance" },
  { key: "materials", label: "Materials" }, // workshop materials (14 Dec 2026)
  { key: "other", label: "Other" },
];

const CAT_COLORS: Record<string, string> = {
  venue: "bg-blue-900/50 text-blue-300",
  contractor: "bg-purple-900/50 text-purple-300",
  freelancer: "bg-indigo-900/50 text-indigo-300",
  equipment: "bg-orange-900/50 text-orange-300",
  transport: "bg-cyan-900/50 text-cyan-300",
  catering: "bg-green-900/50 text-green-300",
  marketing: "bg-pink-900/50 text-pink-300",
  legal: "bg-yellow-900/50 text-yellow-300",
  insurance: "bg-teal-900/50 text-teal-300",
  materials: "bg-amber-900/50 text-amber-300",
  other: "bg-gray-800 text-gray-400",
};

const inp = "w-full rounded-lg px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "var(--psg-card-border)" };

const BLANK: Omit<Supplier, "id"> = {
  name: "", category: "other", contactName: "", email: "", phone: "", website: "", address: "", notes: "", paymentTermsDays: "" as string | number, defaultNominal: null, twsDefaultNominal: null, companyNumber: "",
  insuranceProvider: "", insurancePolicyNo: "", insuranceCover: "", insuranceExpiry: "", preferred: false, materialTypes: "", deliveryNote: "",
};

// The list arrives with the page (loaded on the server by page.tsx); if that failed it loads here
export default function SuppliersView({ initial, openId }: { initial: Supplier[] | null; openId?: number | null }) {
  const { data: session } = useSession();
  const role = (session?.user as { id?: string; role?: string; permissions?: string | null } | undefined)?.role ?? "member";
  // Add, edit and import: admins and staff with the Suppliers tick (10 Dec 2026); delete stays admin-only
  const canEdit = canEditSuppliers(role, (session?.user as { permissions?: string | null } | undefined)?.permissions);
  // What we've spent with each one over the last 12 months (10 Dec 2026): people with Finance only
  const seesSpend = !!session && financeLevel(role, (session?.user as { permissions?: string | null } | undefined)?.permissions) !== null;
  // Bank details from the register (10 Dec 2026): same form, log and Finance notice as on a payment run.
  // Finance and admins only (the same people who see spend); nobody else sees the button.
  const [banked, setBanked] = useState<Record<number, "set" | "check">>({});
  const [bankFor, setBankFor] = useState<number | null>(null);
  const [bankReload, setBankReload] = useState(0);
  // Ratings from shows' close-downs (14 Dec 2026)
  const [ratings, setRatings] = useState<Record<number, { avg: number | null; count: number; latest: { score: number; note: string | null; by: string; show: string; showId: number; at: string }[] }>>({});
  useEffect(() => { fetch("/api/suppliers/ratings").then(r => (r.ok ? r.json() : {})).then(j => setRatings(j && typeof j === "object" ? (j as typeof ratings) : {})).catch(() => {}); }, []);
  const [spend, setSpend] = useState<Record<number, { invoices: number; spent: number; pos: number; poValue: number }> | null>(null);
  useEffect(() => {
    if (!seesSpend) return;
    fetch("/api/suppliers/spend").then(r => (r.ok ? r.json() : null)).then(j => { if (j?.spend) setSpend(j.spend); if (j?.bank) setBanked(j.bank); }).catch(() => {});
  }, [seesSpend, bankReload]);
  const gbp = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 0 });

  const [suppliers, setSuppliers] = useState<Supplier[]>(initial ?? []);
  const [catFilter, setCatFilter] = useState("all");
  // ★ Preferred only, and insurance run out or running out within 30 days (14 Dec 2026)
  const [onlyPreferred, setOnlyPreferred] = useState(false);
  const [onlyInsurance, setOnlyInsurance] = useState(false);
  const [search, setSearch] = useState(() => (openId && initial?.find(s => s.id === openId)?.name) || "");
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Omit<Supplier, "id">>(BLANK);
  const [googling, setGoogling] = useState(false); // find the supplier on Google (14 Dec 2026)
  const [pickedAt, setPickedAt] = useState<{ lat: number; lng: number } | null>(null); // where Google says it is
  // One address box here: street, town and postcode go in together. A new supplier takes what
  // Google has; an existing one only fills its blank boxes.
  const fromGoogle = (p: PlaceHotel) => {
    const addr = [p.address, p.city, p.postcode].filter(Boolean).join(", ");
    setForm(f => {
      const fill = (now: string | null | undefined, g: string | null) => (editing ? (now ?? "") || g || "" : g || now || "");
      return { ...f, name: fill(f.name, p.name), address: fill(f.address, addr || null), phone: fill(f.phone, p.phone), website: fill(f.website, p.website) };
    });
    if (p.lat != null && p.lng != null) setPickedAt({ lat: p.lat, lng: p.lng });
    setGoogling(false);
  };
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false); // Sage import (10 Dec 2026)
  // Ticking several to set their category at once (10 Dec 2026): imported suppliers arrive as "Other"
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkCat, setBulkCat] = useState("equipment");
  const [bulkBusy, setBulkBusy] = useState(false);

  async function load() {
    const r = await fetch("/api/suppliers");
    const d = await r.json();
    if (Array.isArray(d)) setSuppliers(d);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect -- one fallback load on mount when the server sent no data
  useEffect(() => { if (!initial) load(); }, []);

  function startAdd() {
    setForm(BLANK);
    setEditing(null);
    setAdding(true);
    setPickedAt(null); setGoogling(false);
  }

  function startEdit(s: Supplier) {
    setForm({ name: s.name, category: s.category, contactName: s.contactName ?? "", email: s.email ?? "", phone: s.phone ?? "", website: s.website ?? "", address: s.address ?? "", notes: s.notes ?? "", paymentTermsDays: s.paymentTermsDays ?? "", defaultNominal: s.defaultNominal ?? null, twsDefaultNominal: s.twsDefaultNominal ?? null, companyNumber: s.companyNumber ?? "",
      insuranceProvider: s.insuranceProvider ?? "", insurancePolicyNo: s.insurancePolicyNo ?? "", insuranceCover: s.insuranceCover ?? "", insuranceExpiry: s.insuranceExpiry ? s.insuranceExpiry.slice(0, 10) : "", preferred: !!s.preferred, materialTypes: s.materialTypes ?? "", deliveryNote: s.deliveryNote ?? "" });
    setAdding(false);
    setEditing(s);
    setPickedAt(null); setGoogling(false);
  }

  function cancel() { setAdding(false); setEditing(null); }

  async function togglePreferred(s: Supplier) {
    const preferred = !s.preferred;
    setSuppliers(list => list.map(x => (x.id === s.id ? { ...x, preferred } : x)));
    const r = await fetch(`/api/suppliers/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferred }) }).catch(() => null);
    if (!r?.ok) setSuppliers(list => list.map(x => (x.id === s.id ? { ...x, preferred: !preferred } : x)));
  }

  async function save() {
    setSaving(true);
    const payload = { ...form, insuranceExpiry: form.insuranceExpiry || null, contactName: form.contactName || null, email: form.email || null, phone: form.phone || null, website: form.website || null, address: form.address || null, notes: form.notes || null, materialTypes: form.materialTypes || null, deliveryNote: form.deliveryNote || null, ...(pickedAt ?? {}) };
    setPickedAt(null);
    try {
      if (editing) {
        await fetch(`/api/suppliers/${editing.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      } else {
        await fetch("/api/suppliers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      }
      await load();
      cancel();
    } catch {
      await alertDialog("Couldn't reach the Hub. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function del(id: number) {
    if (!await confirmDialog("Delete this supplier?")) return;
    await fetch(`/api/suppliers/${id}`, { method: "DELETE" });
    setSuppliers(s => s.filter(x => x.id !== id));
  }

  async function applyCategory() {
    if (!picked.size) return;
    setBulkBusy(true);
    try {
      const r = await fetch("/api/suppliers/category", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...picked], category: bulkCat }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(d.error ?? "That didn't work. Try again."); return; }
      setSuppliers(list => list.map(x => (picked.has(x.id) ? { ...x, category: bulkCat } : x)));
      setPicked(new Set());
    } finally { setBulkBusy(false); }
  }
  const togglePick = (id: number) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  // Download the register (10 Dec 2026): what the filter and search show, A-Z
  const [exporting, setExporting] = useState(false);
  async function download(kind: "pdf" | "xlsx") {
    setExporting(true);
    try {
      const ex = await import("@/lib/exports");
      const rows = visible.map(s => ({
        name: s.name, category: s.category, contactName: s.contactName, phone: s.phone, email: s.email, website: s.website,
        address: s.address, paymentTermsDays: s.paymentTermsDays == null || s.paymentTermsDays === "" ? null : Number(s.paymentTermsDays),
        accountRef: s.accountRef ?? null, defaultNominal: s.defaultNominal ?? null, notes: s.notes,
      }));
      const cat = CATEGORIES.find(c => c.key === catFilter)?.label ?? "All";
      const showing = [catFilter === "all" ? "All categories" : cat, search ? `matching "${search}"` : null].filter(Boolean).join(", ");
      if (kind === "pdf") await ex.exportSupplierRegisterPDF(rows, showing);
      else await ex.exportSupplierRegisterXLSX(rows);
    } catch { await alertDialog("Couldn't make the file. Try again."); }
    finally { setExporting(false); }
  }

  const visible = suppliers.filter(s => {
    if (catFilter !== "all" && s.category !== catFilter) return false;
    if (onlyPreferred && !s.preferred) return false;
    if (onlyInsurance && !["expired", "soon"].includes(insuranceState(s.insuranceExpiry) ?? "")) return false;
    if (search) {
      const q = search.toLowerCase();
      return s.name.toLowerCase().includes(q) || (s.contactName ?? "").toLowerCase().includes(q) || (s.email ?? "").toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Supplier Register</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>{suppliers.length} supplier{suppliers.length !== 1 ? "s" : ""} on record · <Link href="/look-alikes?kind=suppliers" className="underline">Look-alikes</Link></p>
        </div>
        {canEdit && !adding && !editing && !importing && (
          <div className="flex items-center gap-2">
            <button onClick={() => setImporting(true)} className="px-4 py-2 rounded-lg text-sm font-medium border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "white" }}>
              Import from Sage
            </button>
            <button onClick={startAdd} className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
              + Add Supplier
            </button>
          </div>
        )}
      </div>

      {importing && <SupplierImport onClose={() => setImporting(false)} onDone={() => void load()} />}

      {/* Add / Edit form */}
      {(adding || editing) && (
        <div className="rounded-xl border p-6 space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <h2 className="font-semibold text-white">{editing ? "Edit Supplier" : "New Supplier"}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(role === "admin" || role === "member") && (
              <div className="md:col-span-2">
                {googling
                  ? <GoogleHotelSearch kind="supplier" onPick={fromGoogle} onClose={() => setGoogling(false)} />
                  : <button type="button" onClick={() => setGoogling(true)} className="text-xs text-sky-300 hover:text-sky-200">📍 {editing ? "Fill blank details from Google Maps" : "Find it on Google Maps: address, phone and website"}</button>}
              </div>
            )}
            {/* Companies House look-up (13 Dec 2026): fills the name if empty, the registered office and the number */}
            <div className="md:col-span-2">
              <CompanyLookup start={form.name} onPick={c => setForm(f => ({ ...f, name: f.name.trim() ? f.name : c.name, address: c.address.replace(/\n/g, ", "), companyNumber: c.number }))} />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Name *</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={inp} style={inpStyle} placeholder="Supplier name" />
              {/* Already have this one? (10 Dec 2026): warns, doesn't stop you */}
              {(() => {
                const same = lookAlikes(form.name, suppliers, editing?.id);
                return same.length > 0 ? (
                  <p className="text-xs mt-1" role="status" style={{ color: "#fbbf24" }}>
                    Already in the register: {same.slice(0, 3).map(x => x.name).join(", ")}{same.length > 3 ? ` and ${same.length - 3} more` : ""}. Check it isn&apos;t the same supplier.
                  </p>
                ) : null;
              })()}
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Category</label>
              <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} className={inp} style={inpStyle}>
                {CATEGORIES.filter(c => c.key !== "all").map(c => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Contact name</label>
              <input value={form.contactName ?? ""} onChange={e => setForm(f => ({ ...f, contactName: e.target.value }))} className={inp} style={inpStyle} placeholder="Contact person" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Email</label>
              <input type="email" value={form.email ?? ""} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} className={inp} style={inpStyle} placeholder="contact@example.com" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Phone</label>
              <input value={form.phone ?? ""} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className={inp} style={inpStyle} placeholder="+44 7700 900000" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Website</label>
              <input value={form.website ?? ""} onChange={e => setForm(f => ({ ...f, website: e.target.value }))} className={inp} style={inpStyle} placeholder="https://…" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Payment terms (days)</label>
              <input type="number" min="0" max="365" value={form.paymentTermsDays ?? ""} onChange={e => setForm(f => ({ ...f, paymentTermsDays: e.target.value }))} className={inp} style={inpStyle} placeholder="30" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Nominal code for their invoices (PSG)</label>
              <NominalSelect value={form.defaultNominal} onChange={v => setForm(f => ({ ...f, defaultNominal: v }))} side="cost" blankLabel="None (Sage's purchase default)" className={inp} style={inpStyle} />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Nominal code for their TWS invoices</label>
              <NominalSelect book="tws" ariaLabel="TWS nominal code" value={form.twsDefaultNominal} onChange={v => setForm(f => ({ ...f, twsDefaultNominal: v }))} side="cost" blankLabel="None (TWS Sage's purchase default)" className={inp} style={inpStyle} />
            </div>
            <div className="md:col-span-2 pt-1">
              <span className="block text-xs font-semibold" style={{ color: "var(--psg-muted)" }}>Public liability insurance (contractors: Stage Door warns on the reception tablet when it has run out)</span>
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Insurer</label>
              <input value={form.insuranceProvider ?? ""} onChange={e => setForm(f => ({ ...f, insuranceProvider: e.target.value }))} className={inp} style={inpStyle} placeholder="e.g. Hiscox" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Policy number</label>
              <input value={form.insurancePolicyNo ?? ""} onChange={e => setForm(f => ({ ...f, insurancePolicyNo: e.target.value }))} className={inp} style={inpStyle} />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Cover</label>
              <input value={form.insuranceCover ?? ""} onChange={e => setForm(f => ({ ...f, insuranceCover: e.target.value }))} className={inp} style={inpStyle} placeholder="e.g. £5m" />
            </div>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Runs out on</label>
              <input type="date" value={form.insuranceExpiry ?? ""} onChange={e => setForm(f => ({ ...f, insuranceExpiry: e.target.value }))} className={inp} style={inpStyle} />
            </div>
            <label className="flex items-center gap-2 text-sm self-end pb-2" style={{ color: "var(--psg-muted)" }}>
              <input type="checkbox" checked={!!form.preferred} onChange={e => setForm(f => ({ ...f, preferred: e.target.checked }))} />
              ★ Preferred supplier (listed first)
            </label>
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Company number</label>
              <input value={form.companyNumber ?? ""} onChange={e => setForm(f => ({ ...f, companyNumber: e.target.value.toUpperCase() }))} className={inp} style={inpStyle} placeholder="e.g. 02203926 (Companies House)" maxLength={10} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Address</label>
              <input value={form.address ?? ""} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} className={inp} style={inpStyle} placeholder="Street, City, Postcode" />
            </div>
            {(form.category === "materials" || materialTypesOf(form.materialTypes).length > 0) && (
              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs" style={{ color: "var(--psg-muted)" }}>What they sell the workshop</label>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {MATERIAL_TYPES.map(m => {
                    const on = materialTypesOf(form.materialTypes).includes(m.key);
                    return (
                      <label key={m.key} className="flex items-center gap-1.5 text-sm text-white">
                        <input type="checkbox" checked={on} onChange={() => setForm(f => { const now = materialTypesOf(f.materialTypes); return { ...f, materialTypes: (on ? now.filter(k => k !== m.key) : [...now, m.key]).join(",") }; })} />{m.label}
                      </label>
                    );
                  })}
                </div>
                <input value={form.deliveryNote ?? ""} onChange={e => setForm(f => ({ ...f, deliveryNote: e.target.value }))} className={inp} style={inpStyle} maxLength={300} aria-label="Delivery" placeholder="Delivery: e.g. next day before 10am, free over £250, or collect from Hanley" />
              </div>
            )}
            <div className="md:col-span-2">
              <label className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Notes</label>
              <textarea value={form.notes ?? ""} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} className={inp} style={inpStyle} placeholder="Any useful notes…" />
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <button onClick={save} disabled={!form.name.trim() || saving} className="px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 disabled:opacity-40 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add supplier"}
            </button>
            <button onClick={cancel} className="px-4 py-2 rounded-lg text-sm border hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {catFilter === "materials" && <WorkshopMaterials onEdit={id => { const s = suppliers.find(x => x.id === id); if (s) startEdit(s); }} />}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search suppliers…"
          className="sm:w-64 rounded-lg px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500"
          style={inpStyle}
        />
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map(c => (
            <button key={c.key} onClick={() => setCatFilter(c.key)}
              className="px-3 py-1.5 rounded-lg text-xs border transition-colors"
              style={{
                borderColor: catFilter === c.key ? "var(--psg-blue)" : "var(--psg-card-border)",
                backgroundColor: catFilter === c.key ? "rgba(59,130,246,0.15)" : "transparent",
                color: catFilter === c.key ? "white" : "var(--psg-muted)",
              }}>
              {c.label}
            </button>
          ))}
          {[{ on: onlyPreferred, set: setOnlyPreferred, label: "★ Preferred" }, { on: onlyInsurance, set: setOnlyInsurance, label: "Insurance running out" }].map(f => (
            <button key={f.label} type="button" onClick={() => f.set(v => !v)} aria-pressed={f.on}
              className="px-3 py-1.5 rounded-lg text-xs border transition-colors"
              style={{ borderColor: f.on ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: f.on ? "rgba(59,130,246,0.15)" : "transparent", color: f.on ? "white" : "var(--psg-muted)" }}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5 sm:ml-auto">
          {canEdit && (
            <button type="button" onClick={() => { setPicking(v => !v); setPicked(new Set()); }} aria-pressed={picking}
              className="px-3 py-1.5 rounded-lg text-xs border hover:bg-white/5" style={{ borderColor: picking ? "var(--psg-blue)" : "var(--psg-card-border)", color: picking ? "white" : "var(--psg-muted)" }}>
              {picking ? "Done" : "Set categories"}
            </button>
          )}
          <button type="button" onClick={() => void download("pdf")} disabled={exporting || visible.length === 0} title="Download what's shown as a PDF"
            className="px-3 py-1.5 rounded-lg text-xs border hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>↓ PDF</button>
          <button type="button" onClick={() => void download("xlsx")} disabled={exporting || visible.length === 0} title="Download what's shown as a spreadsheet"
            className="px-3 py-1.5 rounded-lg text-xs border hover:bg-white/5 disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>↓ XLSX</button>
        </div>
      </div>

      {picking && (
        <div className="sticky top-2 z-20 rounded-xl border px-4 py-3 flex flex-wrap items-center gap-3 text-sm" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-blue)" }}>
          <span className="text-white font-medium">{picked.size} ticked</span>
          <button type="button" className="text-xs underline" style={{ color: "var(--psg-muted)" }} onClick={() => setPicked(new Set(visible.map(x => x.id)))}>Tick all {visible.length} shown</button>
          {picked.size > 0 && <button type="button" className="text-xs underline" style={{ color: "var(--psg-muted)" }} onClick={() => setPicked(new Set())}>Clear</button>}
          <span className="sm:ml-auto flex items-center gap-2">
            <label htmlFor="bulk-cat" className="text-xs" style={{ color: "var(--psg-muted)" }}>Set category to</label>
            <select id="bulk-cat" value={bulkCat} onChange={e => setBulkCat(e.target.value)} className="rounded-lg px-2 py-1.5 text-sm text-white border" style={inpStyle}>
              {CATEGORIES.filter(c => c.key !== "all").map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
            <button type="button" disabled={!picked.size || bulkBusy} onClick={() => void applyCategory()}
              className="px-3 py-1.5 rounded-lg text-sm font-medium text-white disabled:opacity-50" style={{ backgroundColor: "var(--psg-blue)" }}>
              {bulkBusy ? "Saving…" : `Set ${picked.size || ""} ${picked.size === 1 ? "supplier" : "suppliers"}`.replace("  ", " ")}
            </button>
          </span>
        </div>
      )}

      {/* Supplier cards */}
      {visible.length === 0 ? (
        <div className="rounded-xl border p-10 text-center" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <p className="text-sm" style={{ color: "var(--psg-muted)" }}>
            {suppliers.length === 0 ? "No suppliers yet. Add your first one above." : "No suppliers match your filters."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map(s => (
            <div key={s.id} className="rounded-xl border p-5 flex flex-col gap-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
              <div className="flex items-start justify-between gap-2">
                {picking && (
                  <input type="checkbox" className="mt-1 shrink-0" checked={picked.has(s.id)} onChange={() => togglePick(s.id)} aria-label={`Tick ${s.name}`} />
                )}
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-white truncate">
                    {canEdit
                      ? <button type="button" onClick={() => void togglePreferred(s)} aria-pressed={!!s.preferred} title={s.preferred ? "Preferred: press to take the star off" : "Mark as a preferred supplier"} className="mr-1" style={{ color: s.preferred ? "#fbbf24" : "var(--psg-muted)" }}>{s.preferred ? "★" : "☆"}</button>
                      : s.preferred ? <span className="mr-1" style={{ color: "#fbbf24" }} title="Preferred supplier">★</span> : null}
                    {s.name}
                  </h3>
                  <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded-full ${CAT_COLORS[s.category] ?? CAT_COLORS.other}`}>
                    {CATEGORIES.find(c => c.key === s.category)?.label ?? s.category}
                  </span>
                </div>
                {canEdit && !picking && (
                  <div className="flex gap-1 shrink-0">
                    <button onClick={() => startEdit(s)} className="text-xs px-2 py-1 rounded border hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Edit</button>
                    {role === "admin" && <button onClick={() => del(s.id)} className="text-xs px-2 py-1 rounded border border-red-900/40 text-red-400 hover:bg-red-900/20 transition-colors">Del</button>}
                  </div>
                )}
              </div>

              <div className="space-y-1 text-sm">
                {s.contactName && <div className="flex gap-2"><span style={{ color: "var(--psg-muted)" }}>Contact</span><span className="text-white">{s.contactName}</span></div>}
                {s.phone && <div className="flex gap-2"><span style={{ color: "var(--psg-muted)" }}>Phone</span><a href={`tel:${s.phone}`} className="text-blue-400 hover:text-blue-300">{s.phone}</a></div>}
                {s.email && <div className="flex gap-2 min-w-0"><span style={{ color: "var(--psg-muted)" }} className="shrink-0">Email</span><a href={`mailto:${s.email}`} className="text-blue-400 hover:text-blue-300 truncate">{s.email}</a></div>}
                {s.website && <div className="flex gap-2 min-w-0"><span style={{ color: "var(--psg-muted)" }} className="shrink-0">Web</span><a href={s.website} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300 truncate">{s.website.replace(/^https?:\/\//, "")}</a></div>}
                {s.address && <div className="flex gap-2"><span style={{ color: "var(--psg-muted)" }}>Address</span><span className="text-white/70 text-xs">{s.address}</span></div>}
                {materialTypesOf(s.materialTypes).length > 0 && <div className="flex gap-2"><span style={{ color: "var(--psg-muted)" }}>Sells</span><span className="text-white/70 text-xs">{materialTypesOf(s.materialTypes).map(materialLabel).join(", ")}{s.deliveryNote ? ` · ${s.deliveryNote}` : ""}</span></div>}
                {s.insuranceExpiry && (() => {
                  const st = insuranceState(s.insuranceExpiry);
                  const day = new Date(s.insuranceExpiry).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
                  return <div className="flex gap-2"><span style={{ color: "var(--psg-muted)" }}>Insurance</span><span className={st === "expired" ? "text-red-400 font-semibold" : st === "soon" ? "text-amber-300" : "text-white/70"}>{st === "expired" ? `Ran out ${day}` : `Until ${day}`}{s.insuranceProvider ? ` · ${s.insuranceProvider}` : ""}</span></div>;
                })()}
              </div>

              {s.notes && (
                <p className="text-xs pt-2 border-t" style={{ color: "var(--psg-muted)", borderColor: "var(--psg-card-border)" }}>{s.notes}</p>
              )}

              {ratings[s.id] && (
                <div className="text-xs pt-2 border-t space-y-0.5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }} aria-label={`${s.name} ratings`}>
                  <div><span className="text-yellow-300">★ {ratings[s.id].avg?.toFixed(1)}</span> from {ratings[s.id].count} show rating{ratings[s.id].count === 1 ? "" : "s"}</div>
                  {ratings[s.id].latest.map((r, i) => <div key={i}><span className="text-yellow-300">{r.score}</span> · <Link href={`/productions/${r.showId}?section=closedown`} className="underline hover:text-white">{r.show}</Link>{r.note ? ` · “${r.note}”` : ""} · {r.by}</div>)}
                </div>
              )}

              {seesSpend && spend && (() => {
                const x = spend[s.id];
                return (
                  <div className="text-xs pt-2 border-t flex flex-wrap items-center gap-x-3 gap-y-1" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }} title="Last 12 months: purchase invoices net of VAT, less credit notes; POs not counting drafts or cancelled">
                    {x && (x.invoices > 0 || x.pos > 0) ? (
                      <>
                        <span><span className="text-white font-medium">{gbp(x.spent)}</span> spent in 12 months</span>
                        <Link href={`/finance?tab=purchase&q=${encodeURIComponent(s.name)}`} className="underline hover:text-white">{x.invoices} invoice{x.invoices === 1 ? "" : "s"}</Link>
                        {x.pos > 0 && <span>{x.pos} PO{x.pos === 1 ? "" : "s"} ({gbp(x.poValue)})</span>}
                      </>
                    ) : <span>Nothing spent in the last 12 months</span>}
                  </div>
                );
              })()}

              {seesSpend && !picking && (
                bankFor === s.id
                  ? <SupplierBankForm supplierId={s.id} party={s.name} onClose={() => setBankFor(null)} onSaved={() => { setBankFor(null); setBankReload(x => x + 1); }} />
                  : <div className="text-xs pt-2 border-t flex flex-wrap items-center gap-x-3 gap-y-1" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                      {banked[s.id] === "set" ? <span>Bank details saved</span>
                        : banked[s.id] === "check" ? <span style={{ color: "#fbbf24" }}>Bank details not checked yet</span>
                        : <span>No bank details</span>}
                      <button type="button" onClick={() => setBankFor(s.id)} className="text-blue-400 hover:text-blue-300">{banked[s.id] ? "Bank details" : "Add bank details"}</button>
                    </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
