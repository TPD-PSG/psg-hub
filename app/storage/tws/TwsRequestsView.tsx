"use client";

// Storage, stage 6 (10 Dec 2026): the storage team answering TWS's storage requests.
import Link from "next/link";
import { useEffect, useState } from "react";
import { confirmDialog } from "@/components/Dialogs";
import { fmtDate } from "@/lib/format";
import { isKind, KINDS } from "@/lib/storageCore";
import { TWS_OPEN, TWS_STATUS } from "@/lib/storageTwsCore";
import { card, inp, muted } from "../bookings/BookingForm";
import { btn, btnMain, pill } from "../items/ui";

type Space = { id: number; code: string; kind: string };
type Req = {
  id: number; status: string; wantsInside: boolean; startDate: string; endDate: string; forWhat: string; reply: string | null; createdAt: string; decidedAt: string | null;
  space: Space | null; offeredSpace: Space | null; job: { number: string; title: string } | null; entity: { name: string; shortName: string | null };
  requestedBy: { name: string } | null; decidedBy: { name: string } | null; booking: { id: number; number: string; status: string } | null;
};
const kind = (k: string) => (isKind(k) ? KINDS[k].short : k);
const hasCard = (k: string) => k === "container20" || k === "container40";
const TONE: Record<string, { bg: string; fg: string }> = {
  waiting: { bg: "#1A2466", fg: "#C9D2F0" }, offered: { bg: "#3A3014", fg: "#F2C46B" }, approved: { bg: "#123B2C", fg: "#7FE0A8" },
  declined: { bg: "#3B1220", fg: "#F49AA8" }, withdrawn: { bg: "#1E2240", fg: "#9AA3C7" },
};
const STAFF_LABEL: Record<string, string> = { ...TWS_STATUS, waiting: "To answer", offered: "Offered another, waiting for TWS" };

export default function TwsRequestsView() {
  const [data, setData] = useState<{ requests: Req[]; spaces: Space[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void fetch("/api/storage/tws-requests").then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {}); }, []);
  if (!data) return <p className="text-sm" style={muted}>Loading…</p>;

  async function act(id: number, body: Record<string, unknown>) {
    setErr(null);
    const r = await fetch("/api/storage/tws-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(j.error ?? "That didn't go through."); return; }
    setData(d => (d ? { ...d, requests: j.requests } : d));
  }

  const open = data.requests.filter(r => TWS_OPEN.includes(r.status)), rest = data.requests.filter(r => !TWS_OPEN.includes(r.status));
  return (
    <div className="flex flex-col gap-5">
      {err && <p role="alert" className="text-sm m-0 p-2 rounded" style={{ background: "#3B1220", color: "#F49AA8" }}>{err}</p>}
      <section className="flex flex-col gap-2" aria-label="To answer">
        <h2 className="text-base font-bold text-white m-0">To answer</h2>
        {open.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing waiting. TWS asks from the Storage page in its space.</p>
          : <ul className="flex flex-col gap-2 m-0 p-0 list-none">{open.map(r => <Row key={r.id} r={r} spaces={data.spaces} act={act} />)}</ul>}
      </section>
      <section className="flex flex-col gap-2" aria-label="Answered">
        <h2 className="text-base font-bold text-white m-0">Answered</h2>
        {rest.length === 0 ? <p className="text-sm m-0" style={muted}>None yet.</p>
          : <ul className="flex flex-col gap-2 m-0 p-0 list-none">{rest.map(r => <Row key={r.id} r={r} spaces={data.spaces} act={act} />)}</ul>}
      </section>
    </div>
  );
}

function Row({ r, spaces, act }: { r: Req; spaces: Space[]; act: (id: number, b: Record<string, unknown>) => Promise<void> }) {
  const [spaceId, setSpaceId] = useState(String(r.space?.id ?? ""));
  const [rate, setRate] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = spaces.find(s => String(s.id) === spaceId);
  const different = !!r.space && !!chosen && chosen.id !== r.space.id;
  const needsRate = !!chosen && !hasCard(chosen.kind);
  const run = async (b: Record<string, unknown>) => { setBusy(true); try { await act(r.id, b); } finally { setBusy(false); } };
  const tone = TONE[r.status] ?? TONE.withdrawn;

  return (
    <li className="rounded-lg border p-3 flex flex-col gap-2" style={card}>
      <div className="flex flex-wrap justify-between gap-3 items-start">
        <div className="flex flex-col gap-1" style={{ minWidth: 0 }}>
          <span className="text-sm"><strong className="text-white">{r.space ? `${r.space.code} · ${kind(r.space.kind)}` : "An inside bay"}</strong> · {fmtDate(r.startDate)} to {fmtDate(r.endDate)}</span>
          <span className="text-sm" style={muted}>{r.forWhat}{r.job ? ` · ${r.job.number} ${r.job.title}` : ""}</span>
          <span className="text-xs" style={muted}>
            {r.entity.shortName ?? r.entity.name} · asked by {r.requestedBy?.name ?? "someone"}, {fmtDate(r.createdAt)}
            {r.offeredSpace && r.status === "offered" ? ` · offered ${r.offeredSpace.code}` : ""}
            {r.decidedBy && r.status !== "waiting" ? ` · ${r.decidedBy.name}` : ""}{r.reply ? ` · “${r.reply}”` : ""}
          </span>
        </div>
        <span className="flex gap-2 items-center">
          <span style={{ ...pill, background: tone.bg, color: tone.fg }}>{STAFF_LABEL[r.status] ?? r.status}</span>
          {r.booking && <Link href={`/storage/bookings/${r.booking.id}`} style={{ color: "#C9D2F0" }} className="text-sm">{r.booking.number}</Link>}
        </span>
      </div>
      {r.status === "waiting" && (
        <div className="flex flex-wrap gap-2 items-end">
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ ...muted, minWidth: 160 }}>{r.space ? "Space" : "Give them"}
            <select value={spaceId} onChange={e => setSpaceId(e.target.value)} style={inp}>
              <option value="">Pick a space</option>
              {spaces.map(s => <option key={s.id} value={s.id}>{s.code} · {kind(s.kind)}</option>)}
            </select>
          </label>
          {needsRate && !different && (
            <label className="flex flex-col gap-1 text-xs font-semibold" style={{ ...muted, width: 130 }}>Weekly rate (£)
              <input type="number" min={0} step="0.01" value={rate} onChange={e => setRate(e.target.value)} style={inp} />
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ ...muted, flex: "1 1 200px" }}>Note to TWS (needed to decline)
            <input value={reply} onChange={e => setReply(e.target.value)} maxLength={500} style={inp} />
          </label>
          <span className="flex gap-2">
            {different
              ? <button type="button" disabled={busy} onClick={() => void run({ action: "offer", spaceId: Number(spaceId), reply })} style={btnMain}>Offer {chosen?.code} instead</button>
              : <button type="button" disabled={busy || !spaceId || (needsRate && !(Number(rate) > 0))} onClick={() => void run({ action: "approve", spaceId: Number(spaceId), weeklyRate: Number(rate) || null, reply })} style={{ ...btnMain, opacity: busy || !spaceId || (needsRate && !(Number(rate) > 0)) ? 0.5 : 1 }}>Approve</button>}
            <button type="button" disabled={busy} onClick={async () => { if (!reply.trim()) { await act(r.id, { action: "decline" }); return; } if (await confirmDialog("Decline this request? TWS is told why.", { danger: true, confirmLabel: "Decline" })) await run({ action: "decline", reply }); }} style={btn}>Decline</button>
          </span>
        </div>
      )}
      {r.status === "offered" && (
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={async () => { if (reply.trim() || (await confirmDialog("Withdraw the offer and decline? TWS is told.", { danger: true, confirmLabel: "Decline" }))) await run({ action: "decline", reply: reply.trim() || "The offered space is no longer available" }); }} style={btn}>Withdraw the offer</button>
        </div>
      )}
    </li>
  );
}
