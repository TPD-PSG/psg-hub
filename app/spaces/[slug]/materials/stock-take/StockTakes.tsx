"use client";

// Stock takes (8 Dec 2026, Toby): count everything or one section. Anyone can count; a workshop manager
// checks the differences and changes the levels.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { alertDialog } from "@/components/Dialogs";
import type { SpaceTheme } from "@/lib/spaces";
import { fmtDate } from "@/lib/format";
import { card, h2, muted, link, btnSolid, label as lbl, pageHeader } from "@/lib/twsUi";

type Take = { id: number; number: number; section: string | null; status: string; startedAt: string; finishedAt: string | null; applied: number | null; value: number | null; startedBy: { name: string } | null; finishedBy: { name: string } | null; _count: { lines: number } };
export type TakesData = { space: SpaceTheme; takes: Take[]; sections: { section: string; items: number }[]; items: number; canApprove: boolean };
const STATUS: Record<string, string> = { counting: "Counting", done: "Done", cancelled: "Cancelled" };
const money = (n: number) => `${n < 0 ? "−" : "+"}£${Math.abs(n).toFixed(2)}`;

export default function StockTakes({ initial }: { initial: TakesData }) {
  const { space, takes, sections } = initial;
  const base = `/spaces/${space.slug}`;
  const router = useRouter();
  const open = takes.find(t => t.status === "counting");
  const [section, setSection] = useState("");
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      const r = await fetch(`/api/spaces/${space.slug}/stock-takes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ section: section || null }) });
      const x = await r.json().catch(() => ({}));
      if (!r.ok) return alertDialog(x.error ?? "That didn't work");
      router.push(`${base}/materials/stock-take/${x.id}`);
    } catch { await alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-3">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{space.name}</Link> › <Link href={`${base}/materials`} style={{ color: "var(--tws-accent-ink)" }}>Materials &amp; kit</Link> › Stock take</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Stock take</h1>
        <p className="text-sm max-w-3xl" style={{ ...muted, margin: 0 }}>Count everything, or one section. Scan each item&apos;s QR label (or find it by name) and put what&apos;s there; the Hub shows what it expects next to it. Nothing changes until a workshop manager checks the differences and presses Finish. Items nobody counts are left as they are.</p>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-6 max-w-4xl">
        {open ? (
          <section style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="flex flex-col gap-2">
            <h2 style={h2}>Stock take {open.number} is going: {open.section ?? "everything"}</h2>
            <p className="text-sm m-0" style={muted}>Started by {open.startedBy?.name ?? "someone"} on {fmtDate(open.startedAt)} · {open._count.lines} items</p>
            <Link href={`${base}/materials/stock-take/${open.id}`} style={{ ...btnSolid, alignSelf: "flex-start", textDecoration: "none" }}>Carry on counting</Link>
          </section>
        ) : (
          <section style={card} className="flex flex-col gap-3">
            <h2 style={h2}>Start a stock take</h2>
            {/* Buttons, not a drop-down: on phones a long drop-down couldn't be scrolled to the lower sections (TWS, 16 Dec 2026) */}
            <div className="flex flex-col gap-2">
              <span id="st-sec" style={lbl}>What to count</span>
              <div className="flex gap-2 flex-wrap" role="radiogroup" aria-labelledby="st-sec">
                {[{ section: "", label: `Everything (${initial.items})` }, ...sections.map(x => ({ section: x.section, label: `${x.section} (${x.items})` }))].map(o => (
                  <button key={o.section || "all"} type="button" role="radio" aria-checked={section === o.section} onClick={() => setSection(o.section)} className="text-sm font-semibold px-3 py-2"
                    style={section === o.section ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "1px solid var(--tws-char)" } : { background: "var(--tws-ground)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)" }}>{o.label}</button>
                ))}
              </div>
              <button type="button" disabled={busy || !initial.items} onClick={start} style={{ ...btnSolid, alignSelf: "flex-start" }}>{busy ? "Starting…" : `Start counting ${section || "everything"}`}</button>
            </div>
            <p className="text-sm m-0" style={muted}>Need labels first? <Link href={`${base}/materials/labels`} style={link}>Print QR labels</Link>.</p>
          </section>
        )}

        <section style={card} className="flex flex-col gap-2" aria-label="Past stock takes">
          <h2 style={h2}>Stock takes</h2>
          {takes.length === 0 ? <p className="text-sm m-0" style={muted}>None yet.</p> : (
            <ul className="flex flex-col">
              {takes.map(t => (
                <li key={t.id} className="py-2.5 flex justify-between gap-3 flex-wrap text-sm" style={{ borderTop: "1px solid var(--tws-line-soft)" }}>
                  <Link href={`${base}/materials/stock-take/${t.id}`} style={link}>Stock take {t.number}: {t.section ?? "everything"}</Link>
                  <span style={muted}>{STATUS[t.status] ?? t.status} · started {fmtDate(t.startedAt)}{t.finishedAt ? ` · ${t.status === "done" ? "finished" : "cancelled"} ${fmtDate(t.finishedAt)} by ${t.finishedBy?.name ?? "someone"}` : ""}{t.status === "done" ? ` · ${t.applied ?? 0} level${t.applied === 1 ? "" : "s"} changed${t.value ? `, ${money(t.value)}` : ""}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
