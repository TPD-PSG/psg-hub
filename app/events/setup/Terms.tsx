"use client";

// Events stage 2.5: the PSG Event T&Cs and PSG's public liability cover, in Events › Set up. Directors change them;
// each save publishes a new version, and contracts already made keep the version they were made from.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { cancellationRows, type CancelBand, type PsgCover } from "@/lib/eventsCore";
import { inputStyle } from "../eventUi";

type Data = { terms: { version: number; body: string; bands: CancelBand[]; publishedAt: string | null; publishedName: string | null; starter: boolean }; psgCover: PsgCover | null; versions: { version: number; publishedAt: string; publishedName: string | null }[]; canEdit: boolean };
const muted = { color: "var(--nl-text-muted)" } as const;

export default function Terms() {
  const [d, setD] = useState<Data | null>(null);
  const [body, setBody] = useState("");
  const [bands, setBands] = useState<{ fromWeeks: string; pct: string }[]>([]);
  const [cover, setCover] = useState({ insurer: "", cover: "", expires: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const take = (j: Data) => {
    setD(j); setBody(j.terms.body);
    setBands(j.terms.bands.map(b => ({ fromWeeks: String(b.fromWeeks), pct: String(b.pct) })));
    setCover({ insurer: j.psgCover?.insurer ?? "", cover: j.psgCover?.cover ?? "", expires: j.psgCover?.expires ?? "" });
  };
  useEffect(() => { fetch("/api/event-records/terms").then(r => (r.ok ? r.json() : null)).then(j => j && take(j)).catch(() => null); }, []);
  async function save(b: unknown, done: string) {
    setMsg(null);
    const r = await fetch("/api/event-records/terms", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg({ ok: false, text: j.error ?? "That didn't save" }); else { take(j); setMsg({ ok: true, text: done }); }
  }
  if (!d) return <p className="text-sm m-0">Loading…</p>;
  const preview = bands.every(b => b.fromWeeks !== "" && b.pct !== "") ? cancellationRows(bands.map(b => ({ fromWeeks: Number(b.fromWeeks), pct: Number(b.pct) }))) : [];
  const ro = !d.canEdit;
  return (
    <div className="flex flex-col gap-4">
      {msg && <p role={msg.ok ? "status" : "alert"} className="text-sm m-0" style={{ color: msg.ok ? "var(--nl-good)" : "var(--nl-bad)" }}>{msg.text}</p>}
      <Panel title="PSG public liability">
        {ro && <p className="text-xs m-0 mb-2" style={muted}>Directors change this.</p>}
        <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          <label className="flex flex-col text-xs gap-1">Insurer<input style={inputStyle} disabled={ro} value={cover.insurer} onChange={e => setCover({ ...cover, insurer: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Cover<input style={inputStyle} disabled={ro} placeholder="£10m" value={cover.cover} onChange={e => setCover({ ...cover, cover: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Expires<input type="date" style={inputStyle} disabled={ro} value={cover.expires} onChange={e => setCover({ ...cover, expires: e.target.value })} /></label>
        </div>
        <p className="text-xs m-0 mt-2" style={muted}>Shown on every event&apos;s Contract and insurance page, and flagged once it runs out.</p>
        {!ro && <div className="mt-3"><Button onClick={() => void save({ psgCover: cover }, "PSG's cover saved")}>Save cover</Button></div>}
      </Panel>

      <Panel title="PSG Event T&Cs">
        <div className="mb-2"><Chip tone={d.terms.starter ? "warn" : "good"}>{d.terms.starter ? "Starter wording: check before first use" : `Version ${d.terms.version}${d.terms.publishedName ? ` · ${d.terms.publishedName}` : ""}`}</Chip></div>
        <p className="text-sm m-0 mb-2" style={muted}>The wording every new event contract is made from. Saving publishes a new version; contracts already made or signed keep theirs. Have the wording checked by PSG&apos;s solicitor before it&apos;s first used.</p>
        <textarea rows={20} style={{ ...inputStyle, width: "100%", boxSizing: "border-box", fontSize: 13, lineHeight: 1.5 }} disabled={ro} value={body} onChange={e => setBody(e.target.value)} aria-label="T&Cs wording" />
        <h3 className="nl-caps m-0 mt-4 mb-2">Cancellation charges (clause 8)</h3>
        <div className="flex flex-col gap-2" style={{ maxWidth: 520 }}>
          {bands.map((b, i) => (
            <div key={i} className="grid items-center gap-2 text-sm" style={{ gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr) 32px" }}>
              <label className="flex items-center gap-2">From<input type="number" min={0} max={104} style={inputStyle} disabled={ro} value={b.fromWeeks} onChange={e => setBands(bands.map((x, j) => (j === i ? { ...x, fromWeeks: e.target.value } : x)))} />weeks</label>
              <label className="flex items-center gap-2"><input type="number" min={0} max={100} style={inputStyle} disabled={ro} value={b.pct} onChange={e => setBands(bands.map((x, j) => (j === i ? { ...x, pct: e.target.value } : x)))} />% of fee</label>
              {!ro && bands.length > 1 ? <button type="button" aria-label="Remove" onClick={() => setBands(bands.filter((_, j) => j !== i))} style={{ background: "none", border: 0, cursor: "pointer" }}>✕</button> : <span />}
            </div>
          ))}
          {!ro && bands.length < 8 && <div><Button kind="outline" icon={Plus} onClick={() => setBands([...bands, { fromWeeks: "", pct: "" }])}>Add a charge</Button></div>}
        </div>
        {preview.length > 0 && (
          <table className="text-sm mt-3" style={{ borderCollapse: "collapse", minWidth: 360 }}>
            <thead><tr className="nl-caps text-left"><th className="py-1 pr-4 font-normal">If cancelled</th><th className="py-1 font-normal">Client pays</th></tr></thead>
            <tbody>{preview.map(r => <tr key={r.when} style={{ borderTop: "1px solid var(--nl-border)" }}><td className="py-1 pr-4">{r.when}</td><td className="py-1">{r.pays}</td></tr>)}</tbody>
          </table>
        )}
        {!ro && <div className="mt-3"><Button onClick={() => void save({ body, cancellation: bands }, `Published as version ${d.terms.version + 1}`)}>{`Publish as version ${d.terms.version + 1}`}</Button></div>}
        {d.versions.length > 0 && <p className="text-xs m-0 mt-3" style={muted}>{`Earlier versions: ${d.versions.map(v => `v${v.version} (${new Date(v.publishedAt).toLocaleDateString("en-GB")})`).join(", ")}`}</p>}
      </Panel>
    </div>
  );
}
