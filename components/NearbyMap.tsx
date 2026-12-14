"use client";
// What's near a place (14 Dec 2026): hotels, venues and suppliers within so many miles, on a small
// OpenStreetMap map with rings, and as a list, nearest first. Each opens in Google Maps. Distances
// are as the crow flies.
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CircleMarker, LayerGroup, Map as LMap } from "leaflet";
import { HOTEL_COLOR, VENUE_COLOR, mapsLink, milesLabel, supplierColor } from "@/lib/geoCore";

type Kind = "hotel" | "venue" | "supplier";
type Item = { kind: Kind; id: number; name: string; sub: string | null; phone?: string | null; postcode: string; lat: number; lng: number; miles: number; stars?: number | null; teamRating?: number | null; teamNote?: string | null; vanParking?: boolean | null };
type Data = { from: { postcode: string; name: string; lat: number; lng: number }; miles: number; items: Item[] };
const KIND: Record<Kind, { label: string; plural: string; color: string; href: (id: number) => string }> = {
  hotel: { label: "Hotel", plural: "Hotels", color: HOTEL_COLOR, href: id => `/hotels?open=${id}` },
  venue: { label: "Venue", plural: "Venues", color: VENUE_COLOR, href: id => `/venues?open=${id}` },
  supplier: { label: "Supplier", plural: "Suppliers", color: "#ea580c", href: id => `/suppliers?open=${id}` },
};
const muted = { color: "var(--psg-muted)" } as const;
const colorOf = (i: { kind: Kind; sub: string | null }) => (i.kind === "supplier" ? supplierColor(i.sub) : KIND[i.kind].color); // a supplier's sub is its kind
const inp = "rounded px-2 py-1 text-xs text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

export default function NearbyMap({ venueId, postcode, kinds = ["hotel", "venue", "supplier"], title }: { venueId?: number; postcode?: string; kinds?: Kind[]; title?: string }) {
  const [miles, setMiles] = useState(15);
  const [show, setShow] = useState<Kind[]>(kinds);
  const [got, setGot] = useState<{ key: string; d: Data | null; err: string } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const dots = useRef(new Map<string, CircleMarker>());
  const [ready, setReady] = useState(false);
  const key = `${venueId ?? ""}|${postcode ?? ""}|${miles}|${kinds.join(",")}`;
  useEffect(() => {
    if (!venueId && !postcode) return;
    let live = true;
    const q = new URLSearchParams({ miles: String(miles), kinds: kinds.map(k => `${k}s`).join(",") });
    if (venueId) q.set("venueId", String(venueId)); else if (postcode) q.set("postcode", postcode);
    fetch(`/api/nearby?${q}`).then(async r => { const j = await r.json().catch(() => null); if (live) setGot({ key, d: r.ok ? j : null, err: r.ok ? "" : j?.error ?? "Couldn't look that up" }); }).catch(() => live && setGot({ key, d: null, err: "Couldn't reach the Hub" }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key covers what's asked
  }, [key]);
  const cur = got?.key === key ? got : null;
  const items = useMemo(() => (cur?.d?.items ?? []).filter(i => show.includes(i.kind)), [cur, show]);
  const hasData = !!cur?.d;
  // The map appears once there's something to show, and goes with the panel
  useEffect(() => {
    if (!hasData) return;
    let gone = false;
    void import("leaflet").then(mod => {
      if (gone || !box.current || map.current) return;
      L.current = mod;
      const m = mod.map(box.current, { zoomControl: true, scrollWheelZoom: false });
      mod.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(m);
      layer.current = mod.layerGroup().addTo(m);
      map.current = m;
      setReady(true);
    });
    return () => { gone = true; map.current?.remove(); map.current = null; layer.current = null; setReady(false); };
  }, [hasData]);
  const d0 = cur?.d;
  useEffect(() => {
    const mod = L.current, lg = layer.current, m = map.current;
    if (!ready || !mod || !lg || !m || !d0) return;
    lg.clearLayers(); dots.current.clear();
    const c: [number, number] = [d0.from.lat, d0.from.lng];
    for (const r of [d0.miles / 2, d0.miles]) mod.circle(c, { radius: r * 1609.34, color: "#6366f1", weight: 1, fill: false, dashArray: "4 4", interactive: false }).addTo(lg);
    mod.circleMarker(c, { radius: 8, color: "#fff", weight: 3, fillColor: "#111827", fillOpacity: 1 }).bindTooltip(d0.from.name).addTo(lg);
    for (const i of items) {
      const k = `${i.kind}${i.id}`;
      const dot = mod.circleMarker([i.lat, i.lng], { radius: 6, color: "#fff", weight: 1.5, fillColor: colorOf(i), fillOpacity: 0.95 })
        .bindTooltip(`${i.name}: ${milesLabel(i.miles)}`)
        .on("mouseover", () => setHover(k)).on("mouseout", () => setHover(null))
        .addTo(lg);
      dots.current.set(k, dot);
    }
    m.fitBounds(mod.latLng(c).toBounds(d0.miles * 2 * 1609.34), { padding: [8, 8] });
  }, [ready, d0, items]);
  useEffect(() => { for (const [k, dot] of dots.current) dot.setRadius(k === hover ? 9 : 6); }, [hover]);
  if (!venueId && !postcode) return null;
  const d = cur?.d;
  return (
    <section aria-label={title ?? "Nearby"} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs" style={muted}>
        {title && <h3 className="text-sm font-semibold text-white m-0 mr-2">{title}</h3>}
        <label className="flex items-center gap-1">Within
          <select aria-label="How far" value={miles} onChange={e => setMiles(Number(e.target.value))} className={inp} style={inpStyle}>{[2, 5, 10, 15, 25, 50].map(m => <option key={m} value={m}>{m} miles</option>)}</select>
        </label>
        {kinds.length > 1 && kinds.map(k => (
          <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={show.includes(k)} onChange={e => setShow(s => (e.target.checked ? [...s, k] : s.filter(x => x !== k)))} /><span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: KIND[k].color }} />{KIND[k].plural}</label>
        ))}
      </div>
      {!cur && <p className="text-xs m-0" style={muted}>Looking…</p>}
      {cur?.err && <p className="text-xs m-0 text-amber-300">{cur.err}</p>}
      {d && (
        <div className="grid gap-3 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)]">
          <div ref={box} role="application" aria-label={`Map: ${items.length} places within ${d.miles} miles of ${d.from.name}`} className="w-full aspect-square rounded border overflow-hidden" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "#e5e7eb", maxWidth: 320 }} />
          <div className="min-w-0">
            {items.length === 0 ? <p className="text-xs m-0" style={muted}>Nothing within {d.miles} miles of {d.from.name}{d.from.name !== d.from.postcode ? ` (${d.from.postcode})` : ""}. Places need a postcode to show here.</p> : (
              <ul className="m-0 p-0 list-none text-sm max-h-72 overflow-y-auto divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
                {items.map(i => {
                  const k = `${i.kind}${i.id}`;
                  return (
                    <li key={k} className="py-1.5 flex flex-wrap items-baseline gap-x-2" onMouseEnter={() => setHover(k)} onMouseLeave={() => setHover(null)} style={{ backgroundColor: hover === k ? "rgba(255,255,255,0.04)" : undefined }}>
                      <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: colorOf(i) }} aria-label={i.kind === "supplier" && i.sub ? `Supplier: ${i.sub}` : KIND[i.kind].label} />
                      <span className="text-white">{i.name}</span>
                      <span className="text-xs tabular-nums text-white/80">{milesLabel(i.miles)}</span>
                      <span className="text-xs" style={muted}>
                        {[i.sub, i.stars ? `${"★".repeat(i.stars)} hotel` : null, i.teamRating ? `our rating ${i.teamRating}/5` : null, i.vanParking ? "van parking" : null, i.phone].filter(Boolean).join(" · ")}
                        {i.teamNote ? ` · “${i.teamNote}”` : ""}
                      </span>
                      <a href={mapsLink(`${i.name} ${i.postcode}`)} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:text-blue-300 ml-auto">Map ↗</a>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="text-[11px] m-0 mt-1" style={muted}>As the crow flies, from postcodes. Driving distances are longer.</p>
          </div>
        </div>
      )}
    </section>
  );
}
