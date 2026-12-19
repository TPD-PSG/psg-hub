"use client";

// Events stage 3.5 (mock-up "Checklist and weather"): day, forecast, gusts, check against the lowest supplier wind
// limit; the Met Office forecast for the venue or the site's postcode. "Open weather plan" goes to Safety and licensing.
import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { inputStyle } from "../eventUi";

type Row = { day: string; phase: string; forecast: string; gusts: string; rainPct: number | null; check: { label: string; tone: "good" | "warn" | "bad" | "plain" } };
type Data = { configured: boolean; live: boolean; place: { label: string; from: "venue" | "postcode" } | null; weatherPostcode: string | null; fetchedAt: string | null; metPlace: string | null; wind: { mph: number; supplier: string } | null; rows: Row[]; waiting: string | null; over: number; near: number };
const muted = { color: "var(--nl-text-muted)" } as const;
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" });
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });

export default function Weather({ eventId, canEdit }: { eventId: number; canEdit: boolean }) {
  const base = `/api/event-records/${eventId}/weather`;
  const [d, setD] = useState<Data | null>(null);
  const [pc, setPc] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) { setD(j); setPc(j.weatherPostcode ?? ""); } else setMsg(j.error ?? "Couldn't load the weather"); }).catch(() => null);
  }, [base]);
  async function call(method: "PUT" | "POST", body: unknown) {
    setBusy(true); setMsg(null);
    const r = await fetch(base, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setD(j); setPc(j.weatherPostcode ?? ""); } else setMsg(j.error ?? "That didn't work");
  }

  return (
    <Panel title="Weather" more={{ href: `/events/${eventId}?section=safety`, label: "Open weather plan" }}>
      <p className="text-xs m-0 mb-2" style={muted}>
        {`Met Office forecast, up to 6 days ahead, checked against the wind limits on supplier certificates${d?.wind ? `: lowest ${d.wind.mph} mph gusts (${d.wind.supplier})` : ""}.`}
      </p>
      {msg && <p role="alert" className="text-sm m-0 mb-2" style={{ color: "var(--nl-bad)" }}>{msg}</p>}
      {!d ? <p className="text-sm m-0" style={muted}>Loading…</p> : (
        <>
          {(d.over > 0 || d.near > 0) && <div className="flex gap-2 mb-2">{d.over > 0 && <Chip tone="bad">{`${d.over} over limit`}</Chip>}{d.near > 0 && <Chip tone="warn">{`${d.near} near limit`}</Chip>}</div>}
          {d.rows.length > 0 ? (
            <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr className="nl-caps text-left">{["Day", "Forecast", "Gusts", "Check"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
              <tbody>{d.rows.map(r => (
                <tr key={r.day} style={{ borderTop: "1px solid var(--nl-border)" }}>
                  <td className="py-2 pr-2"><div className="font-semibold">{day(r.day)}</div><div className="text-xs" style={muted}>{r.phase}</div></td>
                  <td className="py-2 pr-2">{r.forecast}{r.rainPct != null && r.rainPct >= 30 && <span className="text-xs" style={muted}>{` · ${r.rainPct}% rain`}</span>}</td>
                  <td className="py-2 pr-2">{r.gusts}</td>
                  <td className="py-2 pr-2">{r.check.tone === "plain" ? <span className="text-xs" style={muted}>{r.check.label}</span> : <Chip tone={r.check.tone}>{r.check.label}</Chip>}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : (
            <p className="text-sm m-0" style={muted}>
              {!d.place ? "Add the venue on Overview, or a postcode for the site below, to get a forecast."
                : d.waiting ? `The forecast for ${d.place.label} shows here from ${day(d.waiting)} ${new Date(`${d.waiting}T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}, six days before the build.`
                : !d.configured ? "The Met Office forecast isn't switched on yet: it needs the Met Office key on the live Hub."
                : !d.live ? "The forecast is only fetched on the live Hub."
                : "No forecast for the event's days yet."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 mt-3 text-xs" style={muted}>
            {d.place && <span>{`For ${d.place.label}${d.metPlace && d.metPlace !== d.place.label ? ` (Met Office: ${d.metPlace})` : ""}`}</span>}
            {d.fetchedAt && <span>{`${d.place ? "· " : ""}Updated ${when(d.fetchedAt)}`}</span>}
            {canEdit && (
              <span className="flex items-center gap-1 ml-auto">
                <input aria-label="Site postcode for the weather" placeholder="Site postcode" value={pc} onChange={e => setPc(e.target.value.toUpperCase())} style={{ ...inputStyle, width: 120 }} />
                <Button kind="outline" disabled={busy || pc.trim() === (d.weatherPostcode ?? "")} onClick={() => void call("PUT", { weatherPostcode: pc })}>Use postcode</Button>
                {d.configured && d.live && d.place && <Button kind="outline" icon={RefreshCw} disabled={busy} onClick={() => void call("POST", { refresh: true })}>Refresh</Button>}
              </span>
            )}
          </div>
        </>
      )}
    </Panel>
  );
}
