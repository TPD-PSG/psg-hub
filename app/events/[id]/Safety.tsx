"use client";

// Events stage 2.3 (19 Dec 2026, mock-up "Safety and licensing"): the event management plan's parts, numbers per day,
// licences and dates, and the booked suppliers' certificates. Below them, the production's H&S: the show pack
// (risk assessments on the group 1–25 scale, method statements, competent person review, director countersign),
// accidents and near misses, and H&S documents.
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button, Chip, Panel } from "@/components/nl";
import { Modal } from "@/components/Modal";
import { EMP_STATUS, LICENCE_DATE_KINDS, LICENCE_STATUS, LICENCE_SUGGESTIONS, type EmpStatus, type SafetyNumbers } from "@/lib/eventsCore";
import type { TabProps } from "@/app/productions/[id]/shared";
import HealthSafetyTab from "@/app/productions/[id]/tabs/HealthSafety";
import { inputStyle } from "../eventUi";
import SignoffPack from "./SignoffPack";

type Tone = "good" | "warn" | "bad" | null;
type Emp = { key: string; title: string; status: EmpStatus; note: string; show: { label: string; tone: Tone; auto: boolean } };
type Licence = { id: number; what: string; dateKind: string; date: string | null; status: string; reference: string | null; notes: string | null; when: string; show: { label: string; tone: Tone }; site?: string | null };
type Data = {
  emp: Emp[]; numbers: SafetyNumbers; licences: Licence[]; incidents: number; wind: { mph: number; supplier: string } | null;
  certificates: { supplierId: number; supplier: string; kinds: string[]; status: { label: string; tone: Tone } }[];
  pack: { id: number; ras: number; methods: number; reviewed: boolean; countersigned: boolean } | null; canEdit: boolean;
};
const muted = { color: "var(--nl-text-muted)" } as const;
const tone = (t: Tone) => t ?? undefined;
const line = { borderTop: "1px solid var(--nl-border)" } as const;

export default function SafetyPanel({ eventId, tabProps, canEditHs }: { eventId: number; tabProps: TabProps; canEditHs: boolean }) {
  const base = `/api/event-records/${eventId}/safety`;
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"emp" | "numbers" | number | "new" | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    fetch(base).then(async r => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setError(j.error ?? "Couldn't load safety and licensing"); }).catch(() => setError("Couldn't load safety and licensing"));
  }, [base]);
  async function send(url: string, method: string, body?: unknown) {
    setError("");
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error ?? "That didn't save"); return false; }
    setD(j); setTick(t => t + 1); return true;
  }
  if (!d) return error ? <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p> : <p className="text-sm m-0">Loading…</p>;
  const n = d.numbers;
  const lic = typeof modal === "number" ? d.licences.find(l => l.id === modal) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      {error && <p role="alert" className="text-sm m-0" style={{ color: "var(--nl-bad)" }}>{error}</p>}
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
        <Panel title="Event management plan">
          {d.emp.map(p => (
            <div key={p.key} className="flex items-center gap-2 py-2 text-sm" style={line}>
              <span className="flex-1">{p.title}{p.note && <span className="text-xs" style={muted}>{` · ${p.note}`}</span>}</span>
              <Chip tone={tone(p.show.tone)}>{p.show.label}</Chip>
            </div>
          ))}
          <p className="text-xs m-0 mt-2" style={muted}>Risk assessments and method statements come from the H&amp;S pack below; the weather plan from supplier wind limits.</p>
          {d.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setModal("emp")}>Edit the plan</Button></div>}
        </Panel>

        <Panel title="Numbers per day">
          {[["Capacity", n.capacity], ["Medical", n.medical], ["Security (SIA)", n.security], ["Stewards", n.stewards]].map(([k, v]) => (
            <div key={k as string} className="flex gap-3 py-2 text-sm" style={line}><span className="nl-caps" style={{ width: 120 }}>{k}</span><span>{v != null ? String(v) : "–"}</span></div>
          ))}
          {n.notes && <p className="text-sm m-0 py-2" style={{ ...line, whiteSpace: "pre-wrap" }}>{n.notes}</p>}
          <div className="flex gap-3 py-2 text-sm" style={line}><span className="nl-caps" style={{ width: 120 }}>Accidents and near misses</span><span>{d.incidents ? `${d.incidents} logged` : "None logged"} <span style={muted}>· logged on phones, as TWS Safety</span></span></div>
          {d.canEdit && <div className="mt-3"><Button kind="outline" onClick={() => setModal("numbers")}>Edit numbers</Button></div>}
        </Panel>
      </div>

      <Panel title="Licences and dates">
        <div className="flex justify-end mb-2">{d.canEdit && <Button icon={Plus} onClick={() => setModal("new")}>Add</Button>}</div>
        {!d.licences.length ? <p className="text-sm m-0" style={muted}>No licences or dates yet: premises licence or TENs, road closures, SAG meetings, noise plan.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["What", "Date", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.licences.map(l => (
              <tr key={l.id} style={line}>
                <td className="py-2 pr-2">{d.canEdit ? <button type="button" className="nl-focus text-left" style={{ background: "none", border: 0, padding: 0, color: "var(--nl-text)", cursor: "pointer", fontWeight: 600 }} onClick={() => setModal(l.id)}>{l.what}</button> : l.what}{(l.site || l.reference) && <div className="text-xs" style={muted}>{[l.site, l.reference].filter(Boolean).join(" · ")}</div>}</td>
                <td className="py-2 pr-2 whitespace-nowrap">{l.when}</td>
                <td className="py-2"><Chip tone={tone(l.show.tone)}>{l.show.label}</Chip></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </Panel>

      <Panel title="Supplier certificates">
        {!d.certificates.length ? <p className="text-sm m-0" style={muted}>Book suppliers in Suppliers and kit and their certificates show here.</p> : (
          <table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
            <thead><tr className="nl-caps text-left">{["Supplier", "Certificate", "Status"].map(h => <th key={h} className="py-1 pr-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>{d.certificates.map(c => (
              <tr key={c.supplierId} style={line}>
                <td className="py-2 pr-2 font-semibold">{c.supplier}</td>
                <td className="py-2 pr-2">{c.kinds.join(", ") || "–"}</td>
                <td className="py-2"><Chip tone={tone(c.status.tone)}>{c.status.label}</Chip></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {d.wind && <p className="text-sm m-0 mt-2">{`Lowest wind limit: ${d.wind.mph} mph gusts (${d.wind.supplier}).`}</p>}
        <p className="text-xs m-0 mt-2" style={muted}>Certificates are kept on each supplier in Events › Suppliers.</p>
      </Panel>

      <SignoffPack eventId={eventId} canEdit={d.canEdit} refreshKey={tick} />

      <p className="text-xs m-0" style={muted}>The H&amp;S below uses the H&amp;S section: group risk scale, RA layout, competent person review and director countersign.</p>
      <HealthSafetyTab {...tabProps} canEdit={canEditHs} />

      {modal === "emp" && <EmpModal items={d.emp} onClose={() => setModal(null)} onSave={async emp => { if (await send(base, "PUT", { emp })) setModal(null); }} />}
      {modal === "numbers" && <NumbersModal value={n} onClose={() => setModal(null)} onSave={async numbers => { if (await send(base, "PUT", { numbers })) setModal(null); }} />}
      {(modal === "new" || lic) && <LicenceModal licence={lic} onClose={() => setModal(null)}
        onSave={async body => { if (await send(lic ? `${base}/licences/${lic.id}` : `${base}/licences`, lic ? "PUT" : "POST", body)) setModal(null); }}
        onDelete={lic ? async () => { if (await send(`${base}/licences/${lic.id}`, "DELETE")) setModal(null); } : undefined} />}
    </div>
  );
}

function EmpModal({ items, onClose, onSave }: { items: Emp[]; onClose: () => void; onSave: (v: { key: string; title: string; status: EmpStatus; note: string }[]) => void }) {
  const [rows, setRows] = useState(items.map(({ key, title, status, note }) => ({ key, title, status, note })));
  const set = (i: number, p: Partial<(typeof rows)[number]>) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <Modal title="Event management plan" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-2" onSubmit={e => { e.preventDefault(); onSave(rows); }}>
        {rows.map((r, i) => (
          <div key={r.key} className="grid gap-2 items-end" style={{ gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1.4fr) auto" }}>
            <label className="flex flex-col text-xs gap-1">Part<input style={inputStyle} value={r.title} onChange={e => set(i, { title: e.target.value })} /></label>
            <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={r.status} onChange={e => set(i, { status: e.target.value as EmpStatus })}>{Object.entries(EMP_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="flex flex-col text-xs gap-1">Note<input style={inputStyle} value={r.note} onChange={e => set(i, { note: e.target.value })} /></label>
            <button type="button" aria-label={`Remove ${r.title || "this part"}`} className="nl-focus" style={{ background: "none", border: 0, color: "var(--nl-text-muted)", cursor: "pointer", padding: "8px 4px" }} onClick={() => setRows(rs => rs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <div><Button kind="outline" onClick={() => setRows(rs => [...rs, { key: `own${Date.now().toString(36)}`, title: "", status: "to_write", note: "" }])}>Add a part</Button></div>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}

function NumbersModal({ value, onClose, onSave }: { value: SafetyNumbers; onClose: () => void; onSave: (v: Record<string, string>) => void }) {
  const s = (v: number | null) => (v == null ? "" : String(v));
  const [f, setF] = useState({ capacity: s(value.capacity), medical: s(value.medical), security: s(value.security), stewards: s(value.stewards), notes: value.notes });
  const num = (k: "capacity" | "medical" | "security" | "stewards", label: string) => <label className="flex flex-col text-xs gap-1">{label}<input type="number" min={0} style={inputStyle} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>;
  return (
    <Modal title="Numbers per day" onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave(f); }}>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr" }}>{num("capacity", "Capacity")}{num("medical", "Medical (per assessment)")}{num("security", "Security (SIA)")}{num("stewards", "Stewards")}</div>
        <label className="flex flex-col text-xs gap-1">Notes (e.g. different numbers on build days)<textarea rows={3} style={inputStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <div className="flex gap-2 justify-end"><Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}

function LicenceModal({ licence: l, onClose, onSave, onDelete }: { licence: Licence | null; onClose: () => void; onSave: (b: Record<string, unknown>) => void; onDelete?: () => void }) {
  const [f, setF] = useState({ what: l?.what ?? "", dateKind: l?.dateKind ?? "by", date: l?.date?.slice(0, 10) ?? "", status: l?.status ?? "to_apply", reference: l?.reference ?? "", notes: l?.notes ?? "" });
  return (
    <Modal title={l ? l.what : "Add a licence or date"} onClose={onClose}>
      <form className="nl-scope flex flex-col gap-3" onSubmit={e => { e.preventDefault(); onSave({ ...f, date: f.date || null }); }}>
        <label className="flex flex-col text-xs gap-1">What<input list="licence-kinds" style={inputStyle} value={f.what} onChange={e => setF({ ...f, what: e.target.value })} required /><datalist id="licence-kinds">{LICENCE_SUGGESTIONS.map(k => <option key={k} value={k} />)}</datalist></label>
        <div className="grid gap-2" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
          <label className="flex flex-col text-xs gap-1">Date is<select style={inputStyle} value={f.dateKind} onChange={e => setF({ ...f, dateKind: e.target.value })}>{Object.entries(LICENCE_DATE_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="flex flex-col text-xs gap-1">Date<input type="date" style={inputStyle} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label className="flex flex-col text-xs gap-1">Status<select style={inputStyle} value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(LICENCE_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
        </div>
        <label className="flex flex-col text-xs gap-1">Reference<input style={inputStyle} value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} placeholder="Council reference" /></label>
        <label className="flex flex-col text-xs gap-1">Notes<textarea rows={2} style={inputStyle} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
        <div className="flex gap-2 justify-end">{onDelete && <Button kind="outline" onClick={onDelete}>Remove</Button>}<Button kind="outline" onClick={onClose}>Cancel</Button><Button type="submit">Save</Button></div>
      </form>
    </Modal>
  );
}
