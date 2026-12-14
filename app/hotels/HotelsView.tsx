"use client";

import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import GoogleHotelSearch, { AddHotelButtons } from "@/components/GoogleHotelSearch";
import type { PlaceHotel } from "@/lib/googlePlacesCore";
import NearbyMap from "@/components/NearbyMap";
import { cleanPostcode } from "@/lib/geoCore";

export type Hotel = {
  id: number;
  name: string;
  city: string | null;
  address: string | null;
  postcode?: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  stars?: number | null; teamRating?: number | null; teamNote?: string | null; // 14 Dec 2026
  _count: { bookings: number };
};

const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const BLANK = { name: "", city: "", address: "", postcode: "", phone: "", email: "", website: "", notes: "", stars: "", teamRating: "", teamNote: "" };

// The list arrives with the page (loaded on the server by page.tsx); if that failed it loads here
export default function HotelsView({ initial, openId }: { initial: Hotel[] | null; openId?: number | null }) {
  const [hotels, setHotels] = useState<Hotel[]>(initial ?? []);
  const [showForm, setShowForm] = useState(false);
  const [editHotel, setEditHotel] = useState<Hotel | null>(null);
  const [form, setForm] = useState<typeof BLANK & { id?: number; googlePlaceId?: string; lat?: number | null; lng?: number | null }>(BLANK);
  const [finding, setFinding] = useState(false); // the pin +: find it on Google (8 Dec 2026)
  const [search, setSearch] = useState(() => (openId && initial?.find(h => h.id === openId)?.name) || ""); // ?open=<id> from the map
  const [near, setNear] = useState(""); // hotels near a postcode (14 Dec 2026)
  const [saveErr, setSaveErr] = useState("");

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initial) reload(); }, []);

  async function reload() {
    const data = await fetch("/api/hotels").then((r) => r.json());
    setHotels(data);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = form.id
      ? await fetch(`/api/hotels/${form.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      : await fetch("/api/hotels", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    if (!r.ok) { setSaveErr((await r.json().catch(() => null))?.error ?? "Couldn't save the hotel"); return; }
    setSaveErr("");
    setShowForm(false);
    setEditHotel(null);
    setForm(BLANK);
    reload();
  }

  async function deleteHotel(id: number, name: string) {
    if (!await confirmDialog(`Delete ${name}? This will also remove all its bookings.`)) return;
    await fetch(`/api/hotels/${id}`, { method: "DELETE" });
    reload();
  }

  // Found on Google: the form opens filled in, to check before adding
  function fromGoogle(h: PlaceHotel) {
    setForm({ ...BLANK, name: h.name, city: h.city ?? "", address: h.address ?? "", postcode: h.postcode ?? "", phone: h.phone ?? "", website: h.website ?? "", googlePlaceId: h.googlePlaceId, lat: h.lat ?? null, lng: h.lng ?? null });
    setEditHotel(null); setFinding(false); setShowForm(true);
  }

  function openEdit(h: Hotel) {
    setForm({ ...h, city: h.city ?? "", address: h.address ?? "", postcode: h.postcode ?? "", phone: h.phone ?? "", email: h.email ?? "", website: h.website ?? "", notes: h.notes ?? "", stars: h.stars ? String(h.stars) : "", teamRating: h.teamRating ? String(h.teamRating) : "", teamNote: h.teamNote ?? "" });
    setEditHotel(h);
    setShowForm(true);
  }

  const filtered = hotels.filter((h) =>
    !search || h.name.toLowerCase().includes(search.toLowerCase()) || (h.city ?? "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-white">Hotels</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>{hotels.length} in directory</p>
        </div>
        <AddHotelButtons active={finding ? "google" : null} onGoogle={() => setFinding(f => !f)} onManual={() => { setFinding(false); setForm(BLANK); setEditHotel(null); setShowForm(true); }} />
      </div>
      {finding && <GoogleHotelSearch onPick={fromGoogle} onClose={() => setFinding(false)} />}

      <div className="flex flex-wrap gap-3">
        <input className={inp + " max-w-xs"} style={inpStyle} placeholder="Search name or city…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <input className={inp + " max-w-[14rem]"} style={inpStyle} placeholder="Hotels near a postcode…" aria-label="Hotels near a postcode" value={near} onChange={(e) => setNear(e.target.value)} />
      </div>
      {cleanPostcode(near) && (
        <div className="rounded-lg border p-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <NearbyMap postcode={cleanPostcode(near)!} kinds={["hotel"]} title={`Hotels near ${cleanPostcode(near)}`} />
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="text-center py-16" style={{ color: "var(--psg-muted)" }}>{hotels.length === 0 ? "No hotels in the directory yet." : "No results."}</p>
      ) : (
        <div className="rounded-lg border overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ borderBottom: "1px solid var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.03)" }}>
                <th className="px-4 py-3 text-left font-medium text-white">Hotel</th>
                <th className="px-4 py-3 text-left font-medium text-white">City</th>
                <th className="px-4 py-3 text-left font-medium text-white">Contact</th>
                <th className="px-4 py-3 text-left font-medium text-white">Bookings</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((h) => (
                <tr key={h.id} className="border-t hover:bg-white/5 transition-colors group" style={{ borderColor: "var(--psg-card-border)" }}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-white">{h.name}{h.stars ? <span className="ml-2 text-xs text-yellow-300" title={`${h.stars}-star hotel`}>{"★".repeat(h.stars)}</span> : null}</p>
                    {(h.teamRating || h.teamNote) && <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{h.teamRating ? <>Our rating <span className="text-white">{h.teamRating}/5</span></> : null}{h.teamRating && h.teamNote ? " · " : ""}{h.teamNote ? `“${h.teamNote}”` : ""}</p>}
                    {(h.address || h.postcode) && <p className="text-xs mt-0.5" style={{ color: "var(--psg-muted)" }}>{[h.address, h.postcode].filter(Boolean).join(", ")}</p>}
                  </td>
                  <td className="px-4 py-3" style={{ color: "var(--psg-muted)" }}>{h.city || "—"}</td>
                  <td className="px-4 py-3 text-xs" style={{ color: "var(--psg-muted)" }}>
                    {h.phone && <div>{h.phone}</div>}
                    {h.email && <div>{h.email}</div>}
                    {h.website && <div><a href={h.website} target="_blank" rel="noreferrer" className="hover:underline" style={{ color: "var(--psg-blue)" }}>{h.website}</a></div>}
                  </td>
                  <td className="px-4 py-3 text-sm" style={{ color: "var(--psg-muted)" }}>{h._count.bookings}</td>
                  <td className="px-4 py-3 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="flex gap-3">
                      <button onClick={() => openEdit(h)} className="text-xs text-blue-400 hover:text-blue-300">Edit</button>
                      <button onClick={() => deleteHotel(h.id, h.name)} className="text-xs text-red-400 hover:text-red-300">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto border" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
            <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold text-white">{editHotel ? "Edit Hotel" : "Add Hotel"}</h2>
              <button onClick={() => { setShowForm(false); setForm(BLANK); }} className="text-xl hover:text-white transition-colors" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={save} className="px-5 py-4 space-y-3">
              <F label="Name *"><input required className={inp} style={inpStyle} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></F>
              <div className="grid grid-cols-2 gap-3">
                <F label="City"><input className={inp} style={inpStyle} value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} /></F>
                <F label="Phone"><input className={inp} style={inpStyle} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} /></F>
              </div>
              <div className="grid grid-cols-[2fr_1fr] gap-3"><F label="Address"><input className={inp} style={inpStyle} value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} /></F><F label="Postcode"><input className={inp} style={inpStyle} value={form.postcode} onChange={(e) => setForm((f) => ({ ...f, postcode: e.target.value }))} /></F></div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Email"><input type="email" className={inp} style={inpStyle} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></F>
                <F label="Website"><input className={inp} style={inpStyle} value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} placeholder="https://…" /></F>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Stars"><select className={inp} style={inpStyle} value={form.stars} onChange={(e) => setForm((f) => ({ ...f, stars: e.target.value }))}><option value="">Not known</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} star{n > 1 ? "s" : ""}</option>)}</select></F>
                <F label="Our rating"><select className={inp} style={inpStyle} value={form.teamRating} onChange={(e) => setForm((f) => ({ ...f, teamRating: e.target.value }))}><option value="">Not rated</option>{[[5, "5 · Great, book again"], [4, "4 · Good"], [3, "3 · OK"], [2, "2 · Poor"], [1, "1 · Avoid"]].map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></F>
              </div>
              <F label="What the team says"><input className={inp} style={inpStyle} maxLength={300} placeholder="e.g. Quiet rooms, early breakfast, van parking round the back" value={form.teamNote} onChange={(e) => setForm((f) => ({ ...f, teamNote: e.target.value }))} /></F>
              <F label="Notes"><textarea rows={2} className={inp} style={inpStyle} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></F>
              {saveErr && <p role="alert" className="text-sm text-red-400">{saveErr}</p>}
              <div className="flex gap-3 pt-2">
                <button type="submit" className="text-white px-4 py-2 rounded text-sm font-medium hover:opacity-90 transition-opacity" style={{ backgroundColor: "var(--psg-blue)" }}>{editHotel ? "Save Changes" : "Add Hotel"}</button>
                <button type="button" onClick={() => { setShowForm(false); setForm(BLANK); }} className="border px-4 py-2 rounded text-sm hover:bg-white/5 transition-colors" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      {label && <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{label}</label>}
      {children}
    </div>
  );
}
