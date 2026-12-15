"use client";
// The map (14 Dec 2026): every venue, supplier and hotel the Hub can place, as coloured dots on
// OpenStreetMap (only this page may show its map pictures). Filters, search and a click for details.
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LMap, LayerGroup } from "leaflet";
import { BASE_COLOR, HOTEL_COLOR, VENUE_COLOR, mapsLink, supplierColor, visitDates } from "@/lib/geoCore";

type Kind = "venue" | "supplier" | "hotel";
type Pt = { kind: Kind; id: number; name: string; sub: string | null; tag: string; postcode: string; lat: number; lng: number; phone?: string | null; extra?: string | null; shows?: { id: number; name: string; from: string | null; to: string | null }[] };
type Data = { base: { name: string; postcode: string; lat: number; lng: number } | null; points: Pt[]; missing: number };
const KIND: Record<Kind, { plural: string; color: string; href: (id: number) => string }> = {
  venue: { plural: "Venues", color: VENUE_COLOR, href: id => `/venues?open=${id}` },
  supplier: { plural: "Suppliers", color: "#ea580c", href: id => `/suppliers?open=${id}` },
  hotel: { plural: "Hotels", color: HOTEL_COLOR, href: id => `/hotels?open=${id}` },
};
const muted = { color: "var(--psg-muted)" } as const;
const CAT_LABEL: Record<string, string> = { venue: "Venues", contractor: "Contractors", freelancer: "Freelancers", equipment: "Equipment", transport: "Transport", catering: "Catering", marketing: "Marketing", legal: "Legal", insurance: "Insurance", materials: "Materials", other: "Other" };
const inp = "rounded-lg px-3 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** A venue's shows coming in (15 Dec 2026): up to 6, each linked to its production. */
function showsHtml(p: Pt): string {
  if (p.kind !== "venue") return "";
  const list = p.shows ?? [];
  if (!list.length) return `<div style="margin:6px 0;color:#6b7280">No shows booked in yet</div>`;
  const rows = list.slice(0, 6).map(x => `<li><a href="/productions/${x.id}">${esc(x.name)}</a> · ${esc(visitDates(x.from, x.to))}</li>`).join("");
  const more = list.length > 6 ? `<li>and ${list.length - 6} more</li>` : "";
  return `<div style="margin:6px 0"><b>Shows coming in</b><ul style="margin:2px 0 0;padding-left:16px">${rows}${more}</ul></div>`;
}

export default function MapView() {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState<Kind[]>(["venue", "supplier", "hotel"]); // suppliers: by their own ticks below
  // Each kind of supplier has its own tick (14 Dec 2026); freelancers start off, as most are
  // people's home addresses and they'd crowd the map
  const [offCats, setOffCats] = useState<string[]>(["freelancer"]);
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch("/api/map").then(async r => { const j = await r.json().catch(() => null); if (r.ok) setData(j); else setErr(j?.error ?? "Couldn't load the map"); }).catch(() => setErr("Couldn't reach the Hub"));
  }, []);
  useEffect(() => {
    let gone = false;
    void import("leaflet").then(mod => {
      if (gone || !box.current || map.current) return;
      L.current = mod;
      const m = mod.map(box.current, { zoomControl: true, attributionControl: true }).setView([53.0, -1.8], 6);
      mod.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      setReady(true);
    });
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  const cats = useMemo(() => [...new Set((data?.points ?? []).filter(p => p.kind === "supplier").map(p => p.tag))].sort(), [data]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.points ?? []).filter(p => show.includes(p.kind) && (p.kind !== "supplier" || !offCats.includes(p.tag)) && (!needle || `${p.name} ${p.sub ?? ""} ${p.postcode}`.toLowerCase().includes(needle)));
  }, [data, show, offCats, q]);

  useEffect(() => {
    const mod = L.current, lg = layer.current;
    if (!ready || !mod || !lg) return;
    lg.clearLayers();
    if (data?.base) mod.circleMarker([data.base.lat, data.base.lng], { radius: 9, color: "#fff", weight: 3, fillColor: BASE_COLOR, fillOpacity: 1 }).bindPopup(`<b>${esc(data.base.name)}</b><br>${esc(data.base.postcode)}`).addTo(lg);
    for (const p of shown) {
      const k = KIND[p.kind];
      mod.circleMarker([p.lat, p.lng], { radius: 6, color: "#fff", weight: 1.5, fillColor: p.kind === "supplier" ? supplierColor(p.tag) : k.color, fillOpacity: 0.9 }) // each kind of supplier its own colour
        .bindTooltip(esc(p.name))
        .bindPopup(`<b>${esc(p.name)}</b><br>${[p.sub, p.kind === "supplier" ? p.tag : null, p.extra, p.phone, p.postcode].filter(Boolean).map(x => esc(String(x))).join("<br>")}<br>${showsHtml(p)}<a href="${k.href(p.id)}">Open in the Hub</a> · <a href="${mapsLink(`${p.name} ${p.postcode}`)}" target="_blank" rel="noopener">Google Maps ↗</a>`)
        .addTo(lg);
    }
    if (q.trim() && shown.length && map.current) map.current.fitBounds(mod.latLngBounds(shown.map(p => [p.lat, p.lng] as [number, number])).pad(0.2), { maxZoom: 13 });
  }, [ready, data, shown, q]);

  const count = (k: Kind) => (data?.points ?? []).filter(p => p.kind === k).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="text-2xl font-bold text-white m-0">Map</h1>
        <p className="text-sm m-0" style={muted}>{data ? `${shown.length} of ${data.points.length} places shown${data.missing ? ` · ${data.missing} can't be placed yet (no address, or not found), so aren't on it` : ""}` : err || "Finding everyone… the first time can take a minute"}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input className={inp + " w-56"} style={inpStyle} placeholder="Find a name, town or postcode…" aria-label="Find on the map" value={q} onChange={e => setQ(e.target.value)} />
        {(["venue", "hotel"] as Kind[]).map(k => (
          <label key={k} className="flex items-center gap-1.5 text-sm text-white">
            <input type="checkbox" checked={show.includes(k)} onChange={e => setShow(s => (e.target.checked ? [...s, k] : s.filter(x => x !== k)))} />
            <span className="inline-block w-3 h-3 rounded-full border border-white" style={{ backgroundColor: KIND[k].color }} />{KIND[k].plural} <span style={muted}>({count(k)})</span>
          </label>
        ))}
        {cats.length > 0 && (
          <fieldset className="flex flex-wrap items-center gap-x-3 gap-y-1 border-0 p-0 m-0">
            <legend className="sr-only">Suppliers</legend>
            <span className="text-sm" style={muted}>Suppliers:</span>
            {cats.map(c => {
              const n = (data?.points ?? []).filter(p => p.kind === "supplier" && p.tag === c).length;
              return (
                <label key={c} className="flex items-center gap-1 text-sm text-white">
                  <input type="checkbox" checked={!offCats.includes(c)} onChange={e => setOffCats(o => (e.target.checked ? o.filter(x => x !== c) : [...o, c]))} />
                  <span className="inline-block w-3 h-3 rounded-full border border-white" style={{ backgroundColor: supplierColor(c) }} />
                  {CAT_LABEL[c] ?? c[0].toUpperCase() + c.slice(1)} <span style={muted}>({n})</span>
                </label>
              );
            })}
          </fieldset>
        )}
        <span className="flex items-center gap-1.5 text-xs" style={muted}><span className="inline-block w-3 h-3 rounded-full border-2 border-white" style={{ backgroundColor: BASE_COLOR }} />PSG and the workshop, Stoke</span>
      </div>
      <div ref={box} role="application" aria-label="Map of venues, suppliers and hotels" className="w-full rounded-xl border overflow-hidden" style={{ height: "min(72vh, 760px)", borderColor: "var(--psg-card-border)", backgroundColor: "#e5e7eb" }} />
      <p className="text-[11px] m-0" style={muted}>Places anywhere in the world: from a Google Maps pick, a UK postcode, or found from the address. Missing one? Edit it and use Find it on Google Maps.</p>
    </div>
  );
}
