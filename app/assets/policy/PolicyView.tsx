"use client";

// Assets stage 3 (15 Dec 2026): read the use policy; an admin edits it and publishes a new version.
import { useEffect, useState } from "react";
import { fmtDateTime } from "@/lib/format";
import { btn, btnMain, card, inp, muted, send } from "../ui";

type Data = {
  policy: { version: number; text: string; publishedAt: string; publishedByName: string | null };
  versions: { id: number; version: number; publishedAt: string; publishedByName: string | null; _count: { issues: number } }[];
  canEdit: boolean;
};

export default function PolicyView() {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/assets/policy").then(r => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setFailed(true));
  }, []);
  if (failed) return <p className="text-sm" style={{ color: "#FFB4A8" }}>The policy didn&apos;t load. Refresh to try again.</p>;
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;
  const p = data.policy;

  async function publish() {
    setBusy(true);
    try { const j = await send("/api/assets/policy", "POST", { text: draft }); if (j) { setData(j); setDraft(null); } }
    finally { setBusy(false); }
  }

  return (
    <div className="grid gap-4 items-start" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(240px, 1fr)" }}>
      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card}>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <span className="text-sm" style={muted}>Version {p.version}, {fmtDateTime(p.publishedAt)}{p.publishedByName ? ` · ${p.publishedByName}` : ""}</span>
          {data.canEdit && draft === null && <button type="button" onClick={() => setDraft(p.text)} style={btn}>Change it</button>}
        </div>
        {draft === null ? <div className="text-sm whitespace-pre-wrap text-white">{p.text}</div> : (
          <>
            <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={28} style={{ ...inp, fontFamily: "inherit" }} aria-label="Policy text" />
            <span className="flex gap-2">
              <button type="button" disabled={busy || draft.trim() === p.text.trim()} onClick={() => void publish()} style={btnMain}>{busy ? "Saving…" : `Publish as version ${p.version + 1}`}</button>
              <button type="button" onClick={() => setDraft(null)} style={btn}>Cancel</button>
            </span>
            <span className="text-xs" style={muted}>Kit already signed for stays signed under its own version. New signatures use the new one.</span>
          </>
        )}
      </section>
      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card}>
        <h2 className="text-base font-bold text-white m-0">Versions</h2>
        {data.versions.map(v => (
          <p key={v.id} className="text-sm m-0" style={muted}><span className="text-white">v{v.version}</span> · {fmtDateTime(v.publishedAt)}{v.publishedByName ? ` · ${v.publishedByName}` : ""} · {v._count.issues} signature{v._count.issues === 1 ? "" : "s"}</p>
        ))}
      </section>
    </div>
  );
}
