"use client";
// Phone apps stage 4 (9 Dec 2026): on a show's H&S tab, the documents crew must read and sign in the PSG Hub
// app (RAMS, method statements). Each is signed once per version; "New version" replaces the file and asks
// everyone again. Shows who has signed the current version and who hasn't yet.
import { useCallback, useEffect, useRef, useState } from "react";
import { alertDialog } from "@/components/Dialogs";

type Doc = { id: number; name: string; crewSign: boolean; version: number; versionAt: string; signed: { name: string; at: string }[]; waiting: string[] };

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function ShowCrewSignsPanel({ productionId, canEdit, refreshKey }: { productionId: number; canEdit: boolean; refreshKey?: number }) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [replacing, setReplacing] = useState<number | null>(null);
  const load = useCallback(() => fetch(`/api/productions/${productionId}/crew-app/signs`).then(r => (r.ok ? r.json() : null)).then(d => setDocs(d?.docs ?? [])).catch(() => {}), [productionId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  async function tick(d: Doc, on: boolean) {
    setBusy(d.id);
    const r = await fetch(`/api/productions/${productionId}/crew-app/signs`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docId: d.id, crewSign: on }) });
    setBusy(null);
    if (!r.ok) await alertDialog("That didn't save. Try again.");
    load();
  }
  async function newVersion(f: File) {
    if (replacing == null) return;
    setBusy(replacing);
    const fd = new FormData();
    fd.append("file", f);
    const r = await fetch(`/api/hs-documents/${replacing}`, { method: "PUT", body: fd });
    setBusy(null); setReplacing(null);
    if (!r.ok) await alertDialog((await r.json().catch(() => null))?.error ?? "That didn't upload. Try again.");
    load();
  }

  if (!docs || docs.length === 0) return null;
  return (
    <div className="rounded-lg border p-4 space-y-3" style={card}>
      <div>
        <h3 className="text-sm font-semibold text-white">Read and sign in the crew app</h3>
        <p className="text-xs mt-1" style={muted}>Tick the documents crew must read and sign (RAMS, method statements). Everyone who can see this show in the app (Crew tab) is asked. A new version asks them again.</p>
      </div>
      <input ref={file} type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) newVersion(f); }} />
      {docs.map(d => (
        <div key={d.id} className="rounded border px-3 py-2 space-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
          <div className="flex items-center gap-3 flex-wrap">
            <label className="flex items-center gap-2 text-sm text-white flex-1 min-w-0">
              <input type="checkbox" disabled={!canEdit || busy === d.id} checked={d.crewSign} onChange={e => tick(d, e.target.checked)} />
              <span className="truncate">{d.name}</span>
            </label>
            <span className="text-xs" style={muted}>Version {d.version} · {when(d.versionAt)}</span>
            {canEdit && <button disabled={busy === d.id} onClick={() => { setReplacing(d.id); file.current?.click(); }} className="text-xs border px-2.5 py-1 rounded" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{busy === d.id ? "Uploading…" : "New version"}</button>}
          </div>
          {d.crewSign && (
            <p className="text-xs" style={muted}>
              {d.signed.length ? <>Signed: <span className="text-white">{d.signed.map(s => `${s.name} (${when(s.at)})`).join(", ")}</span></> : "Nobody has signed this version yet."}
              {d.waiting.length > 0 && <> · Not yet: {d.waiting.join(", ")}</>}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
