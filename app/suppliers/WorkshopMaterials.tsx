"use client";
// Workshop materials (14 Dec 2026): who sells The Workshop Stoke what, nearest the workshop first.
import { useEffect, useState } from "react";
import { MATERIAL_TYPES, WORKSHOP_POSTCODE, materialLabel } from "@/lib/workshopMaterialsCore";
import { mapsLink, milesLabel } from "@/lib/geoCore";

type Row = { id: number; name: string; types: string[]; deliveryNote: string | null; contactName: string | null; phone: string | null; email: string | null; website: string | null; address: string | null; postcode: string | null; miles: number | null; preferred: boolean; twsAccountRef: string | null };
const muted = { color: "var(--psg-muted)" } as const;

export default function WorkshopMaterials({ onEdit }: { onEdit: (id: number) => void }) {
  const [type, setType] = useState("");
  const [got, setGot] = useState<{ type: string; rows: Row[]; located: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/suppliers/materials${type ? `?type=${type}` : ""}`).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setGot({ type, rows: j?.suppliers ?? [], located: !!j?.located }); }).catch(() => live && setGot({ type, rows: [], located: false }));
    return () => { live = false; };
  }, [type]);
  const rows = got?.type === type ? got.rows : null;
  return (
    <section aria-label="Workshop materials" className="rounded-xl border p-4 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold text-white m-0">Workshop materials</h2>
        <span className="text-xs" style={muted}>Nearest The Workshop Stoke ({WORKSHOP_POSTCODE}) first, as the crow flies</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {[{ key: "", label: "Everything" }, ...MATERIAL_TYPES].map(m => (
          <button key={m.key} type="button" onClick={() => setType(m.key)} aria-pressed={type === m.key} className="px-2.5 py-1 rounded-lg text-xs border"
            style={{ borderColor: type === m.key ? "var(--psg-blue)" : "var(--psg-card-border)", backgroundColor: type === m.key ? "rgba(59,130,246,0.15)" : "transparent", color: type === m.key ? "white" : "var(--psg-muted)" }}>{m.label}</button>
        ))}
      </div>
      {!rows ? <p className="text-xs m-0" style={muted}>Loading…</p> : rows.length === 0 ? (
        <p className="text-sm m-0" style={muted}>No {type ? materialLabel(type).toLowerCase() : "materials"} suppliers yet. Add a supplier with the Materials category and tick what they sell.</p>
      ) : (
        <ul className="m-0 p-0 list-none divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
          {rows.map(s => (
            <li key={s.id} className="py-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
              <span className="text-white font-medium">{s.preferred ? "★ " : ""}{s.name}</span>
              <span className="text-xs tabular-nums text-white/80">{s.miles != null ? milesLabel(s.miles) : s.postcode ? "distance not found" : "no postcode"}</span>
              <span className="text-xs" style={muted}>{s.types.map(materialLabel).join(", ")}</span>
              <span className="ml-auto flex gap-3 text-xs">
                {s.postcode && <a href={mapsLink(`${s.name} ${s.postcode}`)} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">Map ↗</a>}
                <button type="button" onClick={() => onEdit(s.id)} className="text-blue-400 hover:text-blue-300">Edit</button>
              </span>
              <span className="basis-full text-xs" style={muted}>
                {[s.contactName, s.phone, s.email, s.twsAccountRef ? `TWS Sage ${s.twsAccountRef}` : null].filter(Boolean).join(" · ")}
                {s.deliveryNote ? <><br />Delivery: {s.deliveryNote}</> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {got && !got.located && rows && rows.length > 0 && <p className="text-[11px] m-0 text-amber-300">Couldn&apos;t look up where the workshop is just now, so they&apos;re in name order.</p>}
    </section>
  );
}
