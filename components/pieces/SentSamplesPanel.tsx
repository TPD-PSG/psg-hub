"use client";

// A build's samples as sent to the designer, for its heads of department in My work (read-only):
// each sample's rounds with their images and the designer's answer, the approved image, and the
// recipe and method.
import { useEffect, useState } from "react";
import { card, h2, muted } from "@/lib/twsUi";

type Img = { id: number; caption: string | null; url: string };
type Round = { round: number; sentAt: string; respondedAt: string | null; respondedBy: string | null; outcome: string | null; chosenImageId: number | null; feedback: string | null; images: Img[] };
type Sample = { id: number; name: string; piece: string | null; status: string; statusLabel: string; round: number; maxRounds: number; recipe: string | null; method: string | null; approvedImageId: number | null; approvedAt: string | null; approvedBy: string | null; rounds: Round[] };

const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const tone = (s: string): React.CSSProperties => s === "approved" ? { background: "var(--tws-accent-light)" } : s === "with_designer" ? { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" } : { border: "1px dashed var(--tws-muted)" };
const answer = (r: Round) => !r.respondedAt ? "With the designer" : r.outcome === "approve" ? `Approved${r.respondedBy ? ` by ${r.respondedBy}` : ""}` : `${r.respondedBy ?? "The designer"} asked for ${r.outcome === "more" ? "more rounds" : "another round"}`;

export default function SentSamplesPanel({ jobId }: { jobId: number }) {
  const [samples, setSamples] = useState<Sample[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    fetch(`/api/build-samples/${jobId}`).then(async r => { const d = await r.json().catch(() => ({})); if (r.ok) setSamples(d.samples); else setError(d.error ?? "Couldn't load the samples"); }).catch(() => setError("Couldn't load the samples"));
  }, [jobId]);

  if (error) return <section style={card}><p className="text-sm m-0" style={muted}>{error}</p></section>;
  if (!samples) return <section style={card} aria-label="Samples"><h2 style={h2}>Samples</h2><p className="text-sm" style={muted}>Loading…</p></section>;
  return (
    <section style={card} className="flex flex-col gap-3 min-w-0" aria-label="Samples">
      <h2 style={h2}>Samples sent to the designer</h2>
      <p className="text-xs m-0" style={muted}>What&apos;s been sent, what the designer said, and what&apos;s approved. PSG staff make and send samples on the build&apos;s Scenic Sampling stage.</p>
      {samples.length === 0 && <p className="text-sm m-0" style={muted}>Nothing has been sent to the designer yet.</p>}
      <ul className="m-0 p-0 list-none flex flex-col">
        {samples.map(s => {
          const isOpen = open === s.id;
          const approved = s.rounds.flatMap(r => r.images).find(i => i.id === s.approvedImageId);
          return (
            <li key={s.id} className="py-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--tws-line)" }}>
              <button type="button" className="flex flex-wrap justify-between gap-2 text-left items-center" onClick={() => setOpen(isOpen ? null : s.id)} aria-expanded={isOpen}>
                <span className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                  {(approved ?? s.rounds[0]?.images[0]) && <img src={(approved ?? s.rounds[0].images[0]).url} alt="" width={48} height={36} style={{ width: 48, height: 36, objectFit: "cover" }} />}
                  <span className="font-semibold">{s.name}<span className="font-normal" style={muted}>{s.piece ? ` · ${s.piece}` : ""} · round {s.round} of {s.maxRounds}</span></span>
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5" style={tone(s.status)}>{s.statusLabel}</span>
              </button>
              {isOpen && (
                <div className="flex flex-col gap-3 sm:pl-3">
                  {(s.recipe || s.method) && (
                    <div className="grid gap-2 sm:grid-cols-2 text-sm">
                      {s.recipe && <div><strong className="block text-xs" style={muted}>Recipe</strong><span style={{ whiteSpace: "pre-wrap" }}>{s.recipe}</span></div>}
                      {s.method && <div><strong className="block text-xs" style={muted}>Method</strong><span style={{ whiteSpace: "pre-wrap" }}>{s.method}</span></div>}
                    </div>
                  )}
                  {s.rounds.map(r => (
                    <div key={r.round} className="flex flex-col gap-1.5">
                      <span className="text-xs font-bold uppercase" style={{ letterSpacing: "0.12em", ...muted }}>Round {r.round} · sent {when(r.sentAt)} · {answer(r)}{r.respondedAt ? `, ${when(r.respondedAt)}` : ""}</span>
                      <div className="grid gap-2 grid-cols-2 sm:grid-cols-3">
                        {r.images.map(i => (
                          <a key={i.id} href={i.url} target="_blank" rel="noreferrer" className="flex flex-col text-xs" style={{ color: "var(--tws-ink)", outline: r.chosenImageId === i.id ? "3px solid var(--tws-accent)" : undefined }}>
                            {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                            <img src={i.url} alt={i.caption ?? s.name} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />
                            <span className="px-1 py-0.5">{r.chosenImageId === i.id ? "✓ " : ""}{i.caption ?? ""}</span>
                          </a>
                        ))}
                      </div>
                      {r.feedback && <p className="text-sm m-0">Designer&apos;s notes: “{r.feedback}”</p>}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
