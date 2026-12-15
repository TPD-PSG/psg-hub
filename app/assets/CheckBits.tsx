"use client";

// Assets stage 2 (15 Dec 2026): the check pieces the asset page and the checks due list share: the
// status badge and the form that logs a result (pass or fail, date, who, notes, certificate).
import { useState } from "react";
import { STATUS_WORDS, type CheckStatus } from "@/lib/assetChecksCore";
import { londonToday } from "@/lib/today";
import { btn, btnMain, fileAsDataUrl, inp, lbl, send } from "./ui";

const TONE: Record<CheckStatus, { bg: string; fg: string }> = {
  failed: { bg: "#8B1D2C", fg: "#FFE3E7" }, overdue: { bg: "#8B1D2C", fg: "#FFE3E7" }, due: { bg: "#8A5A00", fg: "#FFF3D6" },
  never: { bg: "#22307A", fg: "#C9D2F0" }, ok: { bg: "#1F6B45", fg: "#E6FFF1" },
};
export function CheckBadge({ s }: { s: CheckStatus }) {
  const t = TONE[s];
  return <span style={{ padding: "2px 9px", fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", borderRadius: 4, background: t.bg, color: t.fg }}>{STATUS_WORDS[s]}</span>;
}

export function LogForm({ checkId, name, onDone, onCancel }: { checkId: number; name: string; onDone: (j: { checks: unknown[] }) => void; onCancel: () => void }) {
  const [f, setF] = useState({ passed: "", doneAt: londonToday(), doneBy: "", notes: "" });
  const [cert, setCert] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const j = await send(`/api/asset-checks/${checkId}/records`, "POST", { ...f, passed: f.passed === "yes", certificate: cert ? { name: cert.name, dataUrl: await fileAsDataUrl(cert) } : null });
      if (j) onDone(j);
    } finally { setBusy(false); }
  }
  return (
    <form onSubmit={save} className="grid gap-2 p-3 rounded-lg" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", background: "rgba(255,255,255,0.04)" }} aria-label={`Log ${name}`}>
      <strong className="text-sm text-white" style={{ gridColumn: "1 / -1" }}>Log {name}</strong>
      <label className={lbl}>Result
        <select value={f.passed} onChange={e => setF(x => ({ ...x, passed: e.target.value }))} style={inp} required>
          <option value="">Pick one</option><option value="yes">Passed</option><option value="no">Failed</option>
        </select>
      </label>
      <label className={lbl}>Done on<input type="date" value={f.doneAt} max={londonToday()} onChange={e => setF(x => ({ ...x, doneAt: e.target.value }))} style={inp} required /></label>
      <label className={lbl}>Done by<input value={f.doneBy} onChange={e => setF(x => ({ ...x, doneBy: e.target.value }))} placeholder="Name or testing company" style={inp} maxLength={120} /></label>
      <label className={lbl}>Certificate (PDF or photo)<input type="file" accept="application/pdf,image/*" onChange={e => setCert(e.target.files?.[0] ?? null)} style={inp} /></label>
      <label className={lbl} style={{ gridColumn: "1 / -1" }}>{f.passed === "no" ? "What failed (needed)" : "Notes"}<input value={f.notes} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} style={inp} maxLength={2000} required={f.passed === "no"} /></label>
      <span className="flex gap-2" style={{ gridColumn: "1 / -1" }}>
        <button type="submit" disabled={busy} style={btnMain}>{busy ? "Saving…" : "Save the result"}</button>
        <button type="button" onClick={onCancel} style={btn}>Cancel</button>
      </span>
    </form>
  );
}
