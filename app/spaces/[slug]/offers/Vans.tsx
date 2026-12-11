"use client";

// Vans already going your way (rentals website stage 6, 11 Dec 2026): the Night Run trips with spare
// space that show on the website, and the delivery discount on them. Trips are ticked in Night Run.
import { useEffect, useState } from "react";
import { api } from "@/components/rentals/shared";
import { card, h2, muted, btnLine, input, label as lbl } from "@/lib/twsUi";

type Van = { id: number; day: string; town: string; postcode: string | null; fromTown: string | null; note: string | null };
type Data = { pct: number; vans: Van[]; lastFromNightRun: string | null };
const day = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function Vans({ slug }: { slug: string }) {
  const url = `/api/spaces/${slug}/rentals/vans`;
  const [data, setData] = useState<Data | null>(null);
  const [pct, setPct] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => { api<Data>(url).then(d => { if (d) { setData(d); setPct(String(d.pct)); } }); }, [url]);
  return (
    <div className="px-4 sm:px-10 pb-10">
      <section style={card} className="flex flex-col gap-3" aria-label="Vans going your way">
        <h2 style={h2}>Vans already going your way</h2>
        <p className="text-sm" style={muted}>Night Run trips with spare space, ticked in Night Run on the job (Spare space for PSG Rentals). The website shows the day, the town and the postcode area for the next 6 weeks, with the discount below off delivery. You price the delivery as usual, less the discount.</p>
        {!data ? <p className="text-sm" style={muted}>Loading…</p> : !data.vans.length ? <p className="text-sm" style={muted}>No vans with space in the next 6 weeks{data.lastFromNightRun ? "" : ": nothing has come from Night Run yet"}.</p> : (
          <ul className="flex flex-col text-sm">
            {data.vans.map(v => <li key={v.id} className="py-2 flex gap-3 flex-wrap" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <b className="w-28">{day(v.day)}</b><span>{v.fromTown ? `${v.fromTown} → ` : ""}{v.town}{v.postcode ? ` (${v.postcode})` : ""}</span>{v.note && <span style={muted}>· {v.note}</span>}
            </li>)}
          </ul>
        )}
        {data && (
          <form className="flex gap-2 items-end flex-wrap" onSubmit={async e => {
            e.preventDefault(); setBusy(true); setSaved(false);
            const r = await api<{ pct: number }>(url, "PUT", { pct: Number(pct) });
            setBusy(false);
            if (r) { setData({ ...data, pct: r.pct }); setSaved(true); }
          }}>
            <div><label style={lbl} htmlFor="van-pct">% off delivery on these vans</label><input id="van-pct" type="number" min={1} max={100} style={{ ...input, width: 120 }} value={pct} onChange={e => { setPct(e.target.value); setSaved(false); }} /></div>
            <button type="submit" disabled={busy || pct === String(data.pct)} style={btnLine}>Save</button>
            {saved && <span className="text-sm" role="status">Saved.</span>}
          </form>
        )}
        {data?.lastFromNightRun && <p className="text-xs" style={muted}>Last update from Night Run: {new Date(data.lastFromNightRun).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" })}.</p>}
      </section>
    </div>
  );
}
