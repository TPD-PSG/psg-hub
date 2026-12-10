"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { RecBoardSettings } from "@/lib/recruitmentPool";
import { Btn, card, field, fieldStyle, muted } from "../recUi";

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <code className="text-xs px-2 py-1 text-white break-all" style={{ background: "rgba(255,255,255,0.06)" }}>{text}</code>
      <Btn onClick={() => navigator.clipboard.writeText(text).then(() => setDone(true)).catch(() => null)}>{done ? "Copied" : "Copy"}</Btn>
    </div>
  );
}

export default function BoardsView() {
  const [d, setD] = useState<RecBoardSettings | null | "no">(null);
  const [keep, setKeep] = useState({ jobOnlyMonths: "", talentPoolMonths: "" });
  const [li, setLi] = useState({ PSG: "", TWS: "" });
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    fetch("/api/recruitment/boards", { cache: "no-store" }).then(r => (r.ok ? r.json() : "no")).then((x: RecBoardSettings | "no") => {
      if (!on) return;
      setD(x);
      if (x !== "no") {
        setKeep({ jobOnlyMonths: String(x.keep.jobOnlyMonths), talentPoolMonths: String(x.keep.talentPoolMonths) });
        setLi({ PSG: x.linkedin.PSG ?? "", TWS: x.linkedin.TWS ?? "" });
      }
    }).catch(() => { if (on) setD("no"); });
    return () => { on = false; };
  }, []);
  const save = async (body: Record<string, unknown>) => {
    setNote(null);
    const r = await fetch("/api/recruitment/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setNote(r.ok ? "Saved" : j.error ?? "That didn't work");
  };
  if (d === "no") return <p className="text-sm" style={muted}>Recruitment is for Hub staff.</p>;
  if (!d) return <p className="text-sm" style={muted}>Loading…</p>;
  const sec = "rounded-xl border p-4 space-y-3";
  return (
    <div className="space-y-4">
      {note && <p role="status" className="text-sm text-white m-0">{note}</p>}
      <section className={sec} style={card} aria-label="Indeed">
        <h2 className="text-base font-bold text-white m-0">Indeed (free listings)</h2>
        <p className="text-sm m-0" style={muted}>Indeed reads this feed every few hours and lists each published job for free. Applicants are sent to the job on our website, so they come in through the careers page and show &quot;Indeed&quot; as their source. Give Indeed this address once (see the to-do list).</p>
        <Copy text={d.feeds.indeed} />
      </section>
      <section className={sec} style={card} aria-label="LinkedIn">
        <h2 className="text-base font-bold text-white m-0">LinkedIn (free listings)</h2>
        <p className="text-sm m-0" style={muted}>LinkedIn lists jobs from this feed for free once it&apos;s linked to each company&apos;s LinkedIn page. Applicants come in through the careers page and show &quot;LinkedIn&quot; as their source.</p>
        <Copy text={d.feeds.linkedin} />
        <div className="grid gap-3 sm:grid-cols-2">
          {(["PSG", "TWS"] as const).map(c => (
            <label key={c} className="text-xs space-y-1 block" style={muted}><span>{c === "PSG" ? "Production Solutions Group" : "The Workshop Stoke"} LinkedIn company id</span>
              <input inputMode="numeric" disabled={!d.admin} value={li[c]} onChange={e => setLi({ ...li, [c]: e.target.value.replace(/\D/g, "") })} className={field} style={fieldStyle} placeholder="The number in your LinkedIn page's admin address" />
            </label>
          ))}
        </div>
        {d.admin && <Btn onClick={() => save({ linkedin: li })}>Save LinkedIn ids</Btn>}
      </section>
      <section className={sec} style={card} aria-label="Keeping applicants' details">
        <h2 className="text-base font-bold text-white m-0">Keeping applicants&apos; details</h2>
        <p className="text-sm m-0" style={muted}>The Hub deletes applicants&apos; details, CVs and notes on these rules, every hour. People who are hired are kept with their staff record. Only how many were deleted is kept (on the Reports page).</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs space-y-1 block" style={muted}><span>&quot;This job only&quot;: months after the job closes</span><input type="number" min={1} max={60} disabled={!d.admin} value={keep.jobOnlyMonths} onChange={e => setKeep({ ...keep, jobOnlyMonths: e.target.value })} className={field} style={fieldStyle} /></label>
          <label className="text-xs space-y-1 block" style={muted}><span>Talent pool (&quot;any job&quot;): months after they agreed</span><input type="number" min={1} max={60} disabled={!d.admin} value={keep.talentPoolMonths} onChange={e => setKeep({ ...keep, talentPoolMonths: e.target.value })} className={field} style={fieldStyle} /></label>
        </div>
        {d.admin ? (
          <div className="flex flex-wrap gap-3 items-center">
            <Btn onClick={() => save({ keep: { jobOnlyMonths: Number(keep.jobOnlyMonths), talentPoolMonths: Number(keep.talentPoolMonths) } })}>Save keeping rules</Btn>
            <span className="text-xs" style={muted}>{d.due ? `${d.due} due for deletion now: the hourly run will do it.` : "No one is due for deletion now."}</span>
          </div>
        ) : <p className="text-xs m-0" style={muted}>Only admins change these.</p>}
      </section>
      {d.admin && (
        <section className={sec} style={card} aria-label="Move from Sage">
          <h2 className="text-base font-bold text-white m-0">Move from Sage Recruitment</h2>
          <p className="text-sm m-0" style={muted}>The one-off move of Sage&apos;s open jobs and talent pool into the Hub.</p>
          <Link href="/recruitment/sage" className="inline-block text-sm font-bold px-3 py-1.5 no-underline" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>Open the move from Sage</Link>
        </section>
      )}
    </div>
  );
}
