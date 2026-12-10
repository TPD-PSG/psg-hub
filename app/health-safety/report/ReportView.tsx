"use client";

// Group H&S stage 6 (board 7): report something from a phone. Pick the company, what it was, and (if you
// know it) the risk assessment it touches: that one is reopened for review and a review action is added.
import { useEffect, useState } from "react";
import Link from "next/link";
import IncidentForm from "@/components/IncidentForm";
import type { MyHs } from "@/lib/hsIncidents";

const muted = { color: "var(--psg-muted)" };
const field = { width: "100%", padding: "10px 12px", border: "1px solid var(--psg-card-border)", borderRadius: 6, fontSize: 15, color: "#fff", backgroundColor: "rgba(255,255,255,0.04)" };

export default function ReportView({ data, kind }: { data: MyHs; kind: string }) {
  const [companyId, setCompanyId] = useState(String(data.me.companyId ?? data.companies[0]?.id ?? ""));
  const [raId, setRaId] = useState("");
  const [ras, setRas] = useState<{ id: number; ref: string; title: string; company: string }[]>([]);
  const [done, setDone] = useState<{ ref: string; path: string } | null>(null);
  useEffect(() => { fetch("/api/hs/ras/options").then(r => (r.ok ? r.json() : null)).then(d => setRas(d?.ras ?? [])).catch(() => {}); }, []);
  const company = data.companies.find(c => String(c.id) === companyId);
  const sites = data.sites.filter(s => s.companyId == null || String(s.companyId) === companyId).map(s => s.name);
  const shown = ras.filter(r => !company || r.company === company.code);

  if (done) return (
    <div className="rounded-xl border px-4 py-5 space-y-3" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }} role="status">
      <h1 className="text-xl font-extrabold text-white m-0">Reported: {done.ref}</h1>
      <p className="text-sm m-0" style={muted}>The H&amp;S leads have been told. Thank you for reporting it.{raId ? " The risk assessment you picked is reopened for review." : ""}</p>
      <div className="flex gap-3 text-sm"><Link href={done.path} className="text-blue-300 hover:underline">Open the report</Link><Link href="/health-safety/me" className="text-blue-300 hover:underline">Back to My H&amp;S</Link></div>
    </div>
  );
  return (
    <div className="space-y-4">
      <div>
        <p className="text-[11px] font-bold tracking-[0.25em] m-0" style={muted}>HEALTH &amp; SAFETY</p>
        <h1 className="text-2xl font-extrabold text-white m-0">Report something</h1>
        <p className="text-sm m-0 mt-1" style={muted}>Anyone hurt? Get help first: call 999 in an emergency.</p>
      </div>
      <label className="block"><span className="text-xs font-semibold" style={muted}>Which company or site</span>
        <select value={companyId} onChange={e => { setCompanyId(e.target.value); setRaId(""); }} style={field}>{data.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </label>
      {shown.length > 0 && (
        <label className="block"><span className="text-xs font-semibold" style={muted}>Risk assessment it touches (if you know)</span>
          <select value={raId} onChange={e => setRaId(e.target.value)} style={field}><option value="">Don&apos;t know / none</option>{shown.map(r => <option key={r.id} value={r.id}>{r.ref} {r.title}</option>)}</select>
        </label>
      )}
      {companyId && (
        <IncidentForm key={companyId} look="hub" venues={sites} reporterName={data.me.name} initialKind={kind} extra={{ raId: raId ? Number(raId) : null }}
          submitUrl={`/api/hs/companies/${companyId}/incidents`} onDone={r => { const x = r as { ref: string; path: string }; setDone({ ref: x.ref, path: x.path }); window.scrollTo(0, 0); }} />
      )}
    </div>
  );
}
