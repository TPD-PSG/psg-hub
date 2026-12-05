"use client";

// What a producer sees from their staffing-coster link (3 Dec 2026): the costing by department and
// day, the totals and notes, a PDF, and Sign off / Ask for changes. No login and no Hub menus.
import { useState } from "react";
import { costerTotals, type CosterContent } from "@/lib/staffingCoster";
import type { CosterForPdf } from "@/lib/costerPdf";
// The PDF tools load only when someone downloads one, not with the page (round 4 audit)
const downloadCosterPDF = async (c: CosterForPdf) => (await import("@/lib/costerPdf")).downloadCosterPDF(c);

export type SignoffView = {
  name: string; sentAt: string | null; sentToName: string | null;
  production: { name: string; productionManager: string | null; logoUrl: string | null } | null;
  content: CosterContent & { rows: (CosterContent["rows"][number] & { name: string | null })[] };
};

const page: React.CSSProperties = { minHeight: "100vh", background: "#f4f5f7", color: "#1a1d21", fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", padding: "24px max(16px, env(safe-area-inset-left, 0px))" };
const cardS: React.CSSProperties = { background: "#fff", border: "1px solid #dfe2e7", borderRadius: 12, padding: 20, maxWidth: 1200, margin: "0 auto 16px", display: "flex", flexDirection: "column", gap: 12 };
const th: React.CSSProperties = { padding: "6px 6px", fontSize: 11, fontWeight: 700, color: "#5f626a", borderBottom: "2px solid #dfe2e7", whiteSpace: "nowrap", textAlign: "center" };
const td: React.CSSProperties = { padding: "6px 6px", fontSize: 13, borderBottom: "1px solid #eef0f3", textAlign: "center" };
const money = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const btn: React.CSSProperties = { padding: "12px 18px", fontWeight: 700, fontSize: 15, borderRadius: 8, border: "none", cursor: "pointer" };

export default function CosterSignoffView({ token, initial }: { token: string; initial: SignoffView | null }) {
  const [done, setDone] = useState<null | "approve" | "changes">(null);
  const [mode, setMode] = useState<null | "approve" | "changes">(null);
  const [name, setName] = useState(initial?.sentToName ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!initial) return (
    <div style={{ ...page, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ ...cardS, maxWidth: 480, textAlign: "center" }}><h1 style={{ fontSize: 20, margin: 0 }}>This link isn&apos;t working</h1>
        <p style={{ color: "#5f626a", margin: 0 }}>It may have been replaced by an updated costing, or it&apos;s already been answered. Ask PSG for an up-to-date link.</p></div>
    </div>
  );
  const c = initial.content;
  const t = costerTotals(c);
  const byRow = new Map(t.rows.map(r => [r.id, r]));

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!mode) return;
    setBusy(true); setErr(null);
    const r = await fetch(`/api/coster-signoff/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: mode, name, note }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) setDone(mode); else setErr(j.error ?? "That didn't send. Try again.");
  }
  const pdf = () => downloadCosterPDF({ name: initial.name, status: "sent", production: initial.production, content: { ...c, rows: c.rows.map(r => ({ ...r, crewId: null })) } });

  return (
    <main style={page}>
      <div style={cardS}>
        <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "#0a1941" }}>Production Solutions Group · Staffing costs</div>
        <h1 style={{ margin: 0, fontSize: 26 }}>{initial.production?.name}</h1>
        <div style={{ color: "#5f626a" }}>{initial.name}{initial.production?.productionManager ? ` · Production Manager: ${initial.production.productionManager}` : ""}</div>
        <div style={{ fontSize: 28, fontWeight: 800 }}>{money(t.total)} <span style={{ fontSize: 14, fontWeight: 500, color: "#5f626a" }}>+ VAT · {t.days} days</span></div>
        {c.notes && <p style={{ margin: 0, whiteSpace: "pre-wrap", color: "#3f434a", fontSize: 14 }}>{c.notes}</p>}
        <div><button type="button" onClick={pdf} style={{ ...btn, background: "#eef0f3", color: "#1a1d21", fontSize: 14, padding: "8px 14px" }}>Download PDF</button></div>
      </div>

      <div style={{ ...cardS, overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", minWidth: "100%" }}>
          <thead><tr>
            <th style={{ ...th, textAlign: "left" }}>Position</th><th style={{ ...th, textAlign: "left" }}>Name</th><th style={{ ...th, textAlign: "right" }}>Rate</th>
            {c.days.map(d => <th key={d.id} style={th}>{d.label || ""}<br />{d.date ? `${WD[new Date(`${d.date}T00:00:00Z`).getUTCDay()]} ${d.date.slice(8, 10)}/${d.date.slice(5, 7)}` : ""}</th>)}
            <th style={th}>Days</th><th style={{ ...th, textAlign: "right" }}>Total</th>
          </tr></thead>
          <tbody>
            {c.departments.map(dept => {
              const rows = c.rows.filter(r => r.deptId === dept.id);
              if (!rows.length) return null;
              const dt = t.departments.find(x => x.id === dept.id)!;
              return [
                <tr key={`h${dept.id}`}><td colSpan={c.days.length + 5} style={{ ...td, textAlign: "left", fontWeight: 800, background: "#f4f5f7", textTransform: "uppercase", fontSize: 12 }}>{dept.name}</td></tr>,
                ...rows.map(r => { const x = byRow.get(r.id)!; return (
                  <tr key={r.id}>
                    <td style={{ ...td, textAlign: "left" }}>{r.position}</td><td style={{ ...td, textAlign: "left", color: "#5f626a" }}>{r.name ?? ""}</td>
                    <td style={{ ...td, textAlign: "right" }}>{r.rate == null ? "" : money(r.rate)}</td>
                    {c.days.map(d => <td key={d.id} style={td}>{r.days[d.id] ?? ""}</td>)}
                    <td style={td}>{x.days || ""}</td><td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{x.total ? money(x.total) : "-"}</td>
                  </tr>); }),
                <tr key={`t${dept.id}`}><td colSpan={c.days.length + 3} style={{ ...td, textAlign: "right", fontWeight: 700 }}>{dept.name} total</td><td style={{ ...td, fontWeight: 700 }}>{dt.days}</td><td style={{ ...td, textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>{money(dt.total)}</td></tr>,
              ];
            })}
            <tr><td colSpan={c.days.length + 3} style={{ ...td, textAlign: "right", fontWeight: 800 }}>Total (ex VAT)</td><td style={{ ...td, fontWeight: 800 }}>{t.days}</td><td style={{ ...td, textAlign: "right", fontWeight: 800, whiteSpace: "nowrap" }}>{money(t.total)}</td></tr>
          </tbody>
        </table>
      </div>

      <div style={{ ...cardS, maxWidth: 640 }}>
        {done ? (
          <p style={{ margin: 0, fontWeight: 700 }}>{done === "approve" ? "Thank you: it's signed off. PSG have been told." : "Thank you: PSG have your comments and will send an updated costing."}</p>
        ) : !mode ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" style={{ ...btn, background: "#15803d", color: "#fff" }} onClick={() => setMode("approve")}>Sign it off</button>
            <button type="button" style={{ ...btn, background: "#eef0f3", color: "#1a1d21" }} onClick={() => setMode("changes")}>Ask for changes</button>
          </div>
        ) : (
          <form onSubmit={send} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }} htmlFor="so-name">Your name</label>
            <input id="so-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} style={{ padding: 10, fontSize: 15, border: "1px solid #c9ccd3", borderRadius: 6 }} />
            <label style={{ fontSize: 13, fontWeight: 600 }} htmlFor="so-note">{mode === "approve" ? "Anything to add (optional)" : "What needs changing"}</label>
            <textarea id="so-note" rows={3} value={note} onChange={e => setNote(e.target.value)} maxLength={1000} style={{ padding: 10, fontSize: 15, border: "1px solid #c9ccd3", borderRadius: 6 }} />
            {err && <p role="alert" style={{ margin: 0, color: "#b91c1c" }}>{err}</p>}
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" disabled={busy} style={{ ...btn, background: mode === "approve" ? "#15803d" : "#0a1941", color: "#fff" }}>{mode === "approve" ? `Sign off ${money(t.total)} + VAT` : "Send to PSG"}</button>
              <button type="button" style={{ ...btn, background: "#eef0f3", color: "#1a1d21" }} onClick={() => setMode(null)}>Back</button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
