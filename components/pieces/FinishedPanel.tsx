"use client";

// Finished (TWS stage rework step 6): a thumbnail of every piece, green when it's complete at every
// stage (samples, build, scenic, final approval, packaged) and red with what's left otherwise. Once
// they're all green, PSG staff can mark the build as finished, which starts Delivery.
import { useCallback, useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { card, h2, muted, btnSolid } from "@/lib/twsUi";

type Piece = { id: number; label: string; thumb: string | null; missing: string[] };
type Data = { me: { staff: boolean; pm: boolean }; pieces: Piece[]; block: string | null; finished: boolean; finishedAt: string | null };

const GREEN = { bg: "#15803d", ink: "#ffffff" }, RED = { bg: "#b91c1c", ink: "#ffffff" };

export default function FinishedPanel({ jobId, onChange }: { jobId: number; onChange?: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { const r = await fetch(`/api/build-finished/${jobId}`); if (r.ok) setData(await r.json()); }, [jobId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the pieces once the panel shows
  useEffect(() => { load(); }, [load]);

  async function finish() {
    setBusy(true);
    const post = (action: string) => fetch(`/api/jobs/${jobId}/stages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: "finished", action }) });
    const st = await fetch(`/api/jobs/${jobId}/stages`).then(r => r.json()).catch(() => null);
    const row = st?.stages?.find((s: { stage: string }) => s.stage === "finished");
    let r: Response | null = null;
    // finally: the busy flag always resets, even if the network drops
    try {
      if (row?.status === "todo") { r = await post("start"); if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "Finished can't start yet"); }
      r = await post("complete");
    } catch { return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
    if (!r.ok) return alertDialog((await r.json().catch(() => ({}))).error ?? "That didn't work");
    await load(); onChange?.();
  }

  if (!data) return <section style={card} aria-label="Finished"><h2 style={h2}>Finished</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  const green = data.pieces.filter(p => !p.missing.length).length;

  return (
    <section style={card} className="flex flex-col gap-4 min-w-0" aria-label="Finished">
      <div className="flex justify-between gap-2 flex-wrap items-baseline">
        <h2 style={h2}>Finished</h2>
        <span className="text-sm font-semibold" style={{ color: data.block ? "var(--tws-muted)" : "var(--tws-accent-ink)" }}>{data.pieces.length ? `${green} of ${data.pieces.length} complete at every stage` : ""}</span>
      </div>
      <p className="text-xs m-0" style={muted}>Green: complete at every stage. Red: still to do, as listed under it.</p>
      {data.pieces.length === 0 && <p className="text-sm m-0" style={muted}>No pieces yet: they come from the quote&apos;s items.</p>}
      <ul className="m-0 p-0 list-none grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        {data.pieces.map(p => {
          const ok = !p.missing.length, c = ok ? GREEN : RED;
          return (
            <li key={p.id} className="flex flex-col" style={{ background: c.bg, color: c.ink, padding: 6 }} aria-label={`${p.label}: ${ok ? "complete" : `still to do: ${p.missing.join(", ")}`}`}>
              {p.thumb
                // eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub
                ? <img src={p.thumb} alt="" style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", background: "#fff" }} />
                : <span style={{ width: "100%", aspectRatio: "4 / 3", background: "rgba(255,255,255,0.15)" }} className="flex items-center justify-center text-xs">No photo yet</span>}
              <span className="text-sm font-bold pt-1.5">{ok ? "✓" : "✕"} {p.label}</span>
              {!ok && <span className="text-[11px]">To do: {p.missing.join(", ")}</span>}
            </li>
          );
        })}
      </ul>
      {data.finished
        ? <p className="text-sm m-0 font-semibold" style={{ color: "var(--tws-accent-ink)" }}>✓ The build is finished{data.finishedAt ? ` (${new Date(data.finishedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })})` : ""}. Delivery is under way.</p>
        : data.me.staff && (
          <div className="flex gap-3 flex-wrap items-center">
            <button type="button" style={btnSolid} disabled={busy || !!data.block} onClick={finish}>Mark build as finished</button>
            {data.block && <span className="text-xs" style={muted}>{data.block}.</span>}
          </div>
        )}
    </section>
  );
}
