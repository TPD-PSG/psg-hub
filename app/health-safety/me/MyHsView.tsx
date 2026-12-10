"use client";

// Group H&S stage 6 (board 7, 10 Dec 2026): My H&S on a phone. Report something (four big buttons),
// what I still have to read and sign (the policy, risk assessments, toolbox talks I was at), my tickets,
// and who's first aider and where the assembly point is on a site today.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog } from "@/components/Dialogs";
import { KIND_LABEL, STATUS_LABEL } from "@/lib/incidentsCore";
import type { MyHs } from "@/lib/hsIncidents";

const box = { background: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const REPORT = [["near_miss", "Near miss"], ["accident", "Accident"], ["hazard", "Hazard spotted"], ["property_damage", "Damaged equipment"]] as const;
const short = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/London" }) : "");

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="px-4 py-3 text-sm" style={box} aria-label={title}>
      <h2 className="text-[10px] font-bold tracking-[0.25em] m-0 mb-1" style={muted}>{title.toUpperCase()}</h2>
      {children}
    </section>
  );
}
function Line({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return <div className="flex justify-between items-center gap-3 py-2" style={{ borderTop: "1px solid var(--psg-card-border)" }}><span style={{ color: "#AEB7E0" }}>{left}</span><strong className="text-right text-white">{right}</strong></div>;
}
/** An arrangement's text with any phone number made tappable. */
function WithCall({ text }: { text: string }) {
  const m = /(\+?\d[\d ]{8,}\d)/.exec(text);
  if (!m) return <>{text}</>;
  return <>{text.replace(m[1], "").replace(/[\s,·-]+$/, "")} · <a href={`tel:${m[1].replace(/\s/g, "")}`} className="text-blue-300">Call</a></>;
}

export default function MyHsView({ data }: { data: MyHs }) {
  const router = useRouter();
  const [siteId, setSiteId] = useState(String(data.siteId ?? ""));
  const site = data.sites.find(s => String(s.id) === siteId) ?? null;
  async function signTalk(id: number) {
    const r = await fetch(`/api/hs/toolbox/${id}/sign`, { method: "POST" });
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
    router.refresh();
  }
  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] font-bold tracking-[0.25em] m-0" style={muted}>HEALTH &amp; SAFETY</p>
        <h1 className="text-2xl font-extrabold text-white m-0">Report something</h1>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {REPORT.map(([k, label]) => <Link key={k} href={`/health-safety/report?kind=${k}`} className="text-center text-white font-bold no-underline px-3 py-4" style={box}>{label}</Link>)}
      </div>

      <Card title="To read and sign">
        {data.toSign.length === 0 && <p className="m-0 py-2" style={muted}>Nothing to sign.</p>}
        {data.toSign.map(t => (
          <Line key={t.key} left={<Link href={t.href} className="hover:underline" style={{ color: "#AEB7E0" }}>{t.what}</Link>}
            right={t.status === "signed" ? <span style={muted}>Signed</span> : t.talkId ? <button type="button" onClick={() => signTalk(t.talkId!)} className="text-blue-300 font-bold whitespace-nowrap">Sign</button> : <Link href={t.href} className="text-blue-300">Read · sign</Link>} />
        ))}
      </Card>

      <Card title="My tickets">
        {data.tickets.length === 0 && <p className="m-0 py-2" style={muted}>No tickets on the Hub yet. <Link href="/health-safety/training" className="text-blue-300">Training and tickets</Link></p>}
        {data.tickets.map(t => <Line key={t.name} left={t.name} right={<span style={{ color: t.state === "expired" ? "#FFB4A8" : t.state === "expiring" ? "#F2C46B" : "#fff" }}>{t.state === "expired" ? `Expired ${short(t.expiresAt)}` : t.expiresAt && t.state === "expiring" ? `Expires ${short(t.expiresAt)}` : "In date"}</span>} />)}
      </Card>

      <Card title="On site today">
        {data.sites.length === 0 ? <p className="m-0 py-2" style={muted}>No sites set up yet.</p> : (
          <>
            <Line left="Site" right={<select value={siteId} onChange={e => setSiteId(e.target.value)} aria-label="Site" className="bg-transparent text-white text-right font-bold">{data.sites.map(s => <option key={s.id} value={s.id} style={{ color: "#000" }}>{s.name}</option>)}</select>} />
            {site?.lines.map(l => <Line key={l.label} left={l.label} right={<WithCall text={l.value} />} />)}
            {site && site.lines.length === 0 && <p className="m-0 py-2" style={muted}>Nothing filled in for this site yet: see Policy and arrangements.</p>}
          </>
        )}
      </Card>

      {data.reported.length > 0 && (
        <Card title="What I've reported">
          {data.reported.map(r => <Line key={r.id} left={<Link href={r.href} className="hover:underline" style={{ color: "#AEB7E0" }}>{r.ref} · {KIND_LABEL[r.kind] ?? r.kind}</Link>} right={STATUS_LABEL[r.status] ?? r.status} />)}
        </Card>
      )}
      <p className="text-xs text-center m-0 pt-1"><Link href="/health-safety" className="text-blue-300">The whole H&amp;S section</Link></p>
    </div>
  );
}
