"use client";

// Storage, stage 6 (10 Dec 2026): the workshop asking PSG Storage for a container (or an inside bay)
// for dates and a build. Shows which spaces are free, in use or already the workshop's, never whose
// things are in the others; the workshop's requests and their answers; taking or turning down an offer.
import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { isKind, KINDS } from "@/lib/storageCore";
import { TWS_OPEN, TWS_STATUS, type TwsSpaceView } from "@/lib/storageTwsCore";
import { btnLine, btnSolid, card, caps, h2, input, label, muted } from "@/lib/twsUi";

type Req = {
  id: number; status: string; wantsInside: boolean; startDate: string; endDate: string; forWhat: string; reply: string | null; createdAt: string;
  space: { code: string; kind: string } | null; offeredSpace: { code: string; kind: string } | null; job: { number: string; title: string } | null;
  booking: { number: string } | null;
};
export type TwsStorageData = { spaces: TwsSpaceView[]; requests: Req[]; jobs: { id: number; number: string; title: string }[]; twsPct: number };

const kind = (k: string) => (isKind(k) ? KINDS[k].short : k);
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const TILE: Record<TwsSpaceView["state"], { bg: string; ink: string; word: string }> = {
  free: { bg: "#DCEBDD", ink: "#2E6B3A", word: "Free" }, inUse: { bg: "#E9E4DA", ink: "#1F2226", word: "In use" }, tws: { bg: "#F3E6D6", ink: "#8A5C30", word: "Yours" },
};

export default function PsgStorageRequest({ slug, initial }: { slug: string; initial: TwsStorageData }) {
  const api = `/api/spaces/${slug}/storage-requests`;
  const [d, setD] = useState(initial);
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [jobId, setJobId] = useState("");
  const [forWhat, setForWhat] = useState("");
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  // With both dates, show what's free for the whole of them
  useEffect(() => {
    if (!from || !until || until < from) return;
    let gone = false;
    void fetch(`${api}?from=${from}&until=${until}`).then(r => (r.ok ? r.json() : null)).then(j => {
      if (gone || !j) return;
      setD(j);
      setPick(p => (p && j.spaces.some((s: TwsSpaceView) => s.id === p && s.state === "free") ? p : null));
    });
    return () => { gone = true; };
  }, [api, from, until]);

  async function call(method: string, body: unknown) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(api, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ text: j.error ?? "That didn't go through. Try again.", bad: true }); return false; }
      setD(j); return true;
    } finally { setBusy(false); }
  }
  async function send(wantsInside: boolean) {
    if (await call("POST", { spaceId: wantsInside ? null : pick, wantsInside, startDate: from, endDate: until, jobId: jobId || null, forWhat })) {
      setPick(null); setForWhat("");
      setMsg({ text: "Sent to PSG Storage. You'll get a notification when they answer." });
    }
  }
  async function answer(r: Req, action: "accept" | "withdraw") {
    const q = action === "accept" ? `Take ${r.offeredSpace?.code} from ${day(r.startDate)} to ${day(r.endDate)}? It's recharged to TWS.`
      : r.status === "offered" ? `Turn down ${r.offeredSpace?.code}? The request closes.` : "Withdraw this request?";
    if (!(await confirmDialog(q, { confirmLabel: action === "accept" ? "Take it" : r.status === "offered" ? "Turn it down" : "Withdraw" }))) return;
    if (await call("PATCH", { id: r.id, action })) setMsg({ text: action === "accept" ? "Done: it's booked for you." : "Closed." });
  }

  const ready = !!from && !!until && until >= from && !!forWhat.trim();
  return (
    <div className="grid gap-4 items-start lg:grid-cols-[minmax(0,1fr)_360px]">
      <section style={card} className="flex flex-col gap-3" aria-label="Ask PSG Storage for a space">
        <div><span style={caps}>PSG Storage</span><h2 style={{ ...h2, marginTop: 4 }}>Ask PSG Storage for a container</h2></div>
        <p className="text-[13px] m-0" style={muted}>You see which containers are free, not whose things are in the others.{from && until ? " Showing what's free for your dates." : " Pick your dates to see what's free for all of them."}</p>
        {d.spaces.length === 0 ? <p className="text-sm m-0" style={muted}>PSG Storage hasn&apos;t put its spaces in yet.</p> : (
          <div role="radiogroup" aria-label="Spaces" className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
            {d.spaces.map(s => {
              const t = TILE[s.state], on = pick === s.id;
              return (
                <button key={s.id} type="button" role="radio" aria-checked={on} disabled={s.state !== "free"} onClick={() => setPick(on ? null : s.id)}
                  style={{ textAlign: "left", background: t.bg, border: on ? "3px solid #8A5C30" : "1px solid var(--tws-line)", padding: on ? "8px 10px" : "10px 12px", minHeight: 64, cursor: s.state === "free" ? "pointer" : "default", color: "#1F2226", fontFamily: "inherit" }}>
                  <span className="flex justify-between text-xs"><strong>{s.code}</strong><span>{kind(s.kind)}</span></span>
                  <strong className="block text-[13px] mt-1" style={{ color: t.ink }}>{t.word}</strong>
                  <span className="text-[11px]" style={{ color: "#6B6F75" }}>{on ? "Picked" : s.note}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          <label><span style={label}>From</span><input type="date" value={from} onChange={e => setFrom(e.target.value)} style={input} /></label>
          <label><span style={label}>Until</span><input type="date" value={until} min={from || undefined} onChange={e => setUntil(e.target.value)} style={input} /></label>
          <label><span style={label}>Build job</span>
            <select value={jobId} onChange={e => setJobId(e.target.value)} style={input}>
              <option value="">None</option>
              {d.jobs.map(j => <option key={j.id} value={j.id}>{j.number} · {j.title}</option>)}
            </select>
          </label>
        </div>
        <label><span style={label}>What for</span><input value={forWhat} onChange={e => setForWhat(e.target.value)} maxLength={300} placeholder="e.g. finished pieces waiting for collection" style={input} /></label>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" disabled={busy || !ready || !pick} onClick={() => void send(false)} style={{ ...btnSolid, opacity: busy || !ready || !pick ? 0.5 : 1 }}>Send request</button>
          <button type="button" disabled={busy || !ready} onClick={() => void send(true)} style={{ ...btnLine, opacity: busy || !ready ? 0.5 : 1 }}>Ask for an inside bay instead</button>
        </div>
        {msg && <p role="status" className="text-sm m-0 font-semibold" style={{ color: msg.bad ? "#B3261E" : "#2E6B3A" }}>{msg.text}</p>}
      </section>

      <section style={card} className="flex flex-col gap-1" aria-label="Your storage requests">
        <h2 style={{ ...h2, marginBottom: 6 }}>Your requests</h2>
        {d.requests.length === 0 && <p className="text-sm m-0" style={muted}>None yet.</p>}
        {d.requests.map(r => (
          <div key={r.id} className="flex flex-col gap-1 py-2 text-[13px]" style={{ borderTop: "1px solid var(--tws-line)" }}>
            <div className="flex justify-between gap-3">
              <span style={muted}>{r.space ? `${r.space.code} · ${kind(r.space.kind)}` : "An inside bay"}{r.booking ? ` · ${r.booking.number}` : ""}</span>
              <strong className="text-right">{r.status === "approved" ? `Approved · until ${day(r.endDate)}` : TWS_STATUS[r.status] ?? r.status}</strong>
            </div>
            <span style={muted}>{day(r.startDate)} to {day(r.endDate)} · {r.forWhat}{r.job ? ` · ${r.job.number}` : ""}</span>
            {r.status === "offered" && r.offeredSpace && <span><strong>Offered {r.offeredSpace.code} · {kind(r.offeredSpace.kind)}</strong> instead</span>}
            {r.reply && <span style={muted}>PSG: {r.reply}</span>}
            {TWS_OPEN.includes(r.status) && (
              <div className="flex gap-2 mt-1">
                {r.status === "offered" && <button type="button" disabled={busy} onClick={() => void answer(r, "accept")} style={{ ...btnSolid, padding: "6px 12px", fontSize: 13 }}>Take it</button>}
                <button type="button" disabled={busy} onClick={() => void answer(r, "withdraw")} style={{ ...btnLine, padding: "6px 12px", fontSize: 13 }}>{r.status === "offered" ? "Turn it down" : "Withdraw"}</button>
              </div>
            )}
          </div>
        ))}
        <div className="flex justify-between gap-3 py-2 text-[13px]" style={{ borderTop: "1px solid var(--tws-line)" }}>
          <span style={muted}>Cost</span><strong className="text-right">Recharged to TWS at the internal rate ({d.twsPct}% of the weekly rate)</strong>
        </div>
        <p className="text-xs m-0 mt-1" style={muted}>PSG Storage approves, offers another space, or says no. Approved use goes on the yard plan and the monthly recharge.</p>
      </section>
    </div>
  );
}
