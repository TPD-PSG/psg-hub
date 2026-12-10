"use client";

// Group H&S stage 7 part 2 (12 Dec 2026): read and sign a show's H&S pack, step 4 of its sign-off. For
// anyone on the pack's read list: staff from My H&S, crew from the crew app ("crew" look). Shows who
// wrote, reviewed and countersigned it, the whole pack as a PDF to read, and "I've read it".
import { useCallback, useEffect, useState } from "react";
import { crewUi } from "@/app/crew-app/CrewAppShell";
import type { PackExport } from "@/lib/hsPackParts";

type View = {
  pack: { id: number; show: string; company: string; consultant: string | null; competentName: string | null; competentQual: string | null; writtenName: string | null; writtenAt: string | null; reviewedName: string | null; reviewedAt: string | null; counterName: string | null; counterAt: string | null; counts: { ras: number; methods: number; cpps: number; files: number } };
  me: { name: string; signedAt: string | null };
};
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function PackReadView({ packId, crew }: { packId: number; crew?: boolean }) {
  const [v, setV] = useState<View | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [read, setRead] = useState(false);
  const url = `/api/crew-app/hs-packs/${packId}`;
  const load = useCallback(() => fetch(url).then(r => (r.ok ? r.json() : null)).then(setV).catch(() => setV(null)), [url]);
  useEffect(() => { load(); }, [load]);

  async function open() {
    setBusy("pdf"); setErr(null);
    try {
      const r = await fetch(`${url}?export=1`);
      if (!r.ok) throw new Error();
      const x = (await r.json()) as PackExport;
      const { buildPackPdf } = await import("@/lib/hsPackPdf");
      const doc = await buildPackPdf(x);
      window.open(URL.createObjectURL(doc.output("blob")), "_blank");
      setRead(true);
    } catch { setErr("Couldn't make the PDF. Check your connection and try again."); }
    setBusy(null);
  }
  async function sign() {
    setBusy("sign"); setErr(null);
    const r = await fetch(url, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(null);
    if (!r.ok) { setErr(j.error ?? "That didn't work"); return; }
    load();
  }

  const t = crew
    ? { card: crewUi.card, muted: crewUi.muted, h: { fontSize: 22, margin: 0 } as React.CSSProperties, btn: { background: crewUi.navy, color: "#fff", border: 0, borderRadius: 10, padding: "12px 16px", fontWeight: 700, fontSize: 16, width: "100%" } as React.CSSProperties, ghost: { background: "#fff", color: crewUi.navy, border: `1px solid ${crewUi.navy}`, borderRadius: 10, padding: "12px 16px", fontWeight: 700, fontSize: 16, width: "100%" } as React.CSSProperties, good: { color: "#14532d" } }
    : { card: { backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)", borderRadius: 8, padding: 16, color: "#fff" } as React.CSSProperties, muted: { color: "var(--psg-muted)" }, h: { fontSize: 20, margin: 0, color: "#fff" } as React.CSSProperties, btn: { background: "#C9D2F0", color: "#000C3B", border: 0, padding: "10px 14px", fontWeight: 700, width: "100%" } as React.CSSProperties, ghost: { background: "transparent", color: "#C9D2F0", border: "1px solid #C9D2F0", padding: "10px 14px", fontWeight: 700, width: "100%" } as React.CSSProperties, good: { color: "#7FE0A8" } };

  if (v === undefined) return <p style={t.muted}>Loading…</p>;
  if (v === null) return <p style={t.muted}>This H&amp;S pack isn&apos;t one you&apos;re asked to read, or it isn&apos;t ready yet.</p>;
  const p = v.pack;
  const rows: [string, string][] = [
    ["Written by", [p.consultant ? `${p.consultant} (outside H&S consultant)` : p.writtenName, day(p.writtenAt)].filter(Boolean).join(" · ")],
    ["Reviewed by", [p.reviewedName, p.competentQual, day(p.reviewedAt)].filter(Boolean).join(" · ")],
    ["Countersigned by", [p.counterName, day(p.counterAt)].filter(Boolean).join(" · ")],
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h1 style={t.h}>{p.show}: H&amp;S pack</h1>
        <p style={{ margin: "4px 0 0", ...t.muted }}>{p.company}</p>
      </div>
      <section style={t.card} aria-label="What's in it">
        <p style={{ margin: 0 }}>{p.counts.ras} risk assessment{p.counts.ras === 1 ? "" : "s"}, {p.counts.methods} method statement{p.counts.methods === 1 ? "" : "s"} and {p.counts.cpps} Construction Phase Plan{p.counts.cpps === 1 ? "" : "s"}{p.counts.files ? `, with the consultant's RAMS (ask the production manager for a copy)` : ""}.</p>
        <dl style={{ margin: "10px 0 0", display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", fontSize: 14 }}>
          {rows.map(([k, val]) => <div key={k} style={{ display: "contents" }}><dt style={t.muted}>{k}</dt><dd style={{ margin: 0 }}>{val || "—"}</dd></div>)}
        </dl>
      </section>
      <button type="button" onClick={open} disabled={!!busy} style={t.ghost}>{busy === "pdf" ? "Making the PDF…" : "Read the pack (PDF)"}</button>
      {v.me.signedAt
        ? <p style={{ margin: 0, fontWeight: 700, ...t.good }}>You signed it on {day(v.me.signedAt)}. Thank you.</p>
        : <>
            <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15 }}>
              <input type="checkbox" checked={read} onChange={e => setRead(e.target.checked)} style={{ marginTop: 3, width: 20, height: 20 }} />
              I&apos;ve read the H&amp;S pack, I understand it, and I&apos;ll follow it. I&apos;ll ask if anything isn&apos;t clear.
            </label>
            <button type="button" onClick={sign} disabled={!!busy || !read} style={{ ...t.btn, opacity: read ? 1 : 0.5 }}>{busy === "sign" ? "Signing…" : `Sign as ${v.me.name}`}</button>
          </>}
      {err && <p role="alert" style={{ margin: 0, color: crew ? "#b91c1c" : "#FFB4A8" }}>{err}</p>}
    </div>
  );
}
