"use client";

// Find a hotel on Google (8 Dec 2026, Toby, like TeamTrack's map-pin +): type a name and town, pick
// one, and its name, address, town, postcode, phone and website come back to fill in. Used on crew
// booking accommodation and the Hotels directory. The two icon buttons sit together: the pin finds
// it on Google, the plain + adds one by hand.
import { useState } from "react";
import type { PlaceHit, PlaceHotel } from "@/lib/googlePlacesCore";

const field = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" } as const;
const muted = { color: "var(--psg-muted)" } as const;

export function PinPlusIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7Zm1 10h-2V10H9V8h2V6h2v2h2v2h-2v2Z" />
    </svg>
  );
}
export function PlusIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** The pair of icon buttons: find on Google, or add by hand. */
export function AddHotelButtons({ onGoogle, onManual, disabled, active }: { onGoogle: () => void; onManual: () => void; disabled?: boolean; active?: "google" | "manual" | null }) {
  const btn = (on: boolean) => `inline-flex items-center justify-center w-8 h-8 rounded border disabled:opacity-40 ${on ? "bg-sky-800 text-white" : "text-sky-300 hover:bg-white/5"}`;
  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" onClick={onGoogle} disabled={disabled} title="Find a hotel on Google" aria-label="Find a hotel on Google" className={btn(active === "google")} style={{ borderColor: "var(--psg-card-border)" }}><PinPlusIcon /></button>
      <button type="button" onClick={onManual} disabled={disabled} title="Add a hotel yourself" aria-label="Add a hotel yourself" className={btn(active === "manual")} style={{ borderColor: "var(--psg-card-border)" }}><PlusIcon /></button>
    </div>
  );
}

// kind "venue" or "supplier" (14 Dec 2026): any place, for the Venues and Suppliers directories
export default function GoogleHotelSearch({ onPick, onClose, busy: outerBusy, kind = "hotel" }: { onPick: (h: PlaceHotel) => void; onClose: () => void; busy?: boolean; kind?: "hotel" | "venue" | "supplier" }) {
  const what = kind;
  const k = kind === "hotel" ? "" : `&kind=${kind}`;
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function search() {
    if (q.trim().length < 2) return;
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/hotel-search?q=${encodeURIComponent(q.trim())}${k}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(j.error ?? "Couldn't search Google"); setHits(null); } else setHits(j.results ?? []);
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }
  async function pick(h: PlaceHit) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/hotel-search?placeId=${encodeURIComponent(h.placeId)}${k}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.hotel) setErr(j.error ?? `Couldn't get that ${what}'s details`); else onPick(j.hotel);
    } catch { setErr("Couldn't reach the Hub"); } finally { setBusy(false); }
  }

  return (
    <div className="rounded border p-3 space-y-2 w-full max-w-xl" style={{ borderColor: "var(--psg-card-border)" }} aria-label={`Find a ${what} on Google`}>
      {/* Not a form (14 Dec 2026): it sits inside the venue and booking forms, and Return here
          must search, not save the form around it */}
      <div role="search" className="flex items-center gap-2">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); void search(); } }} maxLength={120} placeholder={kind === "supplier" ? "Supplier and town, e.g. Travis Perkins Stoke" : kind === "venue" ? "Venue and town, e.g. Grand Theatre Blackpool" : "Hotel and town, e.g. Premier Inn Wimbledon"} aria-label={`${what[0].toUpperCase()}${what.slice(1)} to find on Google`} className="flex-1 min-w-0 rounded px-2 py-1.5 text-sm text-white border" style={field} />
        <button type="button" onClick={() => void search()} disabled={busy || outerBusy || q.trim().length < 2} className="rounded bg-sky-700 hover:bg-sky-600 disabled:opacity-40 px-3 py-1.5 text-sm font-semibold text-white">{busy ? "…" : "Search"}</button>
        <button type="button" onClick={onClose} aria-label="Close the Google search" title="Close" className="text-sm px-1" style={muted}>✕</button>
      </div>
      {err && <p role="alert" className="text-sm text-red-300 m-0">{err}</p>}
      {hits && hits.length === 0 && <p className="text-sm m-0" style={muted}>Nothing found. Try the town as well, or add it yourself with +.</p>}
      {hits && hits.length > 0 && (
        <ul className="m-0 p-0 list-none divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
          {hits.map(h => (
            <li key={h.placeId}>
              <button type="button" disabled={busy || outerBusy} onClick={() => pick(h)} className="w-full text-left py-1.5 px-1 hover:bg-white/5 disabled:opacity-50 rounded">
                <span className="block text-sm text-white font-semibold">{h.name}</span>
                {h.address && <span className="block text-xs" style={muted}>{h.address}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[11px] m-0" style={muted}>From Google Maps. Check the details before you send them to crew.</p>
    </div>
  );
}
