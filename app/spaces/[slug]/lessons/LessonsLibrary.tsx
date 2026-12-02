"use client";

// Lessons library (end of build recap): problems and fixes, what worked well and lessons from every
// build, newest first, with search. Also where each person picks the pages their lessons banner shows on.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { alertDialog } from "@/components/Dialogs";
import { BANNER_PAGES, LESSON_KINDS, LESSON_LABELS, type LessonKind, type BannerPage } from "@/lib/buildLessons";
import { card, muted, input, label as lbl, pageHeader, caps } from "@/lib/twsUi";

type Row = { id: number; kind: LessonKind; text: string; fix: string | null; author: string | null; createdAt: string; job: { id: number; number: string; title: string } };

export default function LessonsLibrary({ slug }: { slug: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<LessonKind | "">("");
  const [pages, setPages] = useState<BannerPage[] | null>(null);

  const load = useCallback(async () => {
    const qs = new URLSearchParams({ ...(q.trim() ? { q: q.trim() } : {}), ...(kind ? { kind } : {}) }).toString();
    const r = await fetch(`/api/spaces/${slug}/lessons${qs ? `?${qs}` : ""}`).catch(() => null);
    const d = r?.ok ? await r.json() : [];
    setRows(Array.isArray(d) ? d : []);
  }, [slug, q, kind]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    fetch(`/api/spaces/${slug}/lesson-banner`).then(r => (r.ok ? r.json() : null)).then(d => setPages(Array.isArray(d?.pages) ? d.pages : [])).catch(() => setPages([]));
  }, [slug]);

  async function toggle(p: BannerPage) {
    if (!pages) return;
    const next = pages.includes(p) ? pages.filter(x => x !== p) : [...pages, p];
    setPages(next);
    const r = await fetch(`/api/spaces/${slug}/lesson-banner`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pages: next }) }).catch(() => null);
    if (!r?.ok) { setPages(pages); await alertDialog("Couldn't save that. Try again."); }
  }

  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <p style={caps} className="m-0">End of build recaps</p>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Lessons</h1>
        <p className="m-0 text-sm max-w-2xl" style={muted}>What went wrong and how to put it right, what worked well, and lessons for next time, from every build. Add to a build&apos;s recap from its <strong>Recap</strong> tab.</p>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 lg:grid-cols-3 items-start">
        <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
          <div className="flex gap-3 flex-wrap items-end">
            <label className="block flex-1 min-w-[12rem]"><span style={lbl}>Search</span><input type="search" style={input} value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. flats, CNC, a build's name" /></label>
            <label className="block"><span style={lbl}>Show</span>
              <select style={input} value={kind} onChange={e => setKind(e.target.value as LessonKind | "")}>
                <option value="">Everything</option>
                {LESSON_KINDS.map(k => <option key={k} value={k}>{LESSON_LABELS[k]}</option>)}
              </select>
            </label>
          </div>
          {rows === null ? <p className="m-0 text-sm" style={muted}>Loading…</p> : rows.length === 0 ? (
            <div style={card}><p className="m-0 text-sm" style={muted}>{q || kind ? "Nothing matches." : "No recaps yet. Open a build and use its Recap tab."}</p></div>
          ) : (
            <ul className="m-0 p-0 flex flex-col gap-3" style={{ listStyle: "none" }}>
              {rows.map(r => (
                <li key={r.id} style={{ ...card, padding: 16, borderLeft: `4px solid ${r.kind === "problem" ? "var(--tws-warn-ink)" : r.kind === "went_well" ? "var(--tws-accent)" : "var(--tws-char)"}` }} className="flex flex-col gap-1.5">
                  <div className="flex gap-2 flex-wrap items-center text-xs" style={muted}>
                    <span className="font-bold" style={{ color: "var(--tws-ink)" }}>{LESSON_LABELS[r.kind]}</span>
                    <span>·</span>
                    <Link href={`/spaces/${slug}/jobs/${r.job.id}/recap`} style={{ color: "var(--tws-accent-ink)", fontWeight: 600 }}>{r.job.number} {r.job.title}</Link>
                  </div>
                  <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: "var(--tws-ink)" }}>{r.text}</p>
                  {r.fix && <p className="m-0 text-sm whitespace-pre-wrap" style={{ color: "var(--tws-ink)" }}><strong>Next time:</strong> {r.fix}</p>}
                  <p className="m-0 text-xs" style={muted}>{r.author ?? "Someone"} · {new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <section style={card} className="flex flex-col gap-3 min-w-0" aria-labelledby="banner-pages">
          <h2 id="banner-pages" className="m-0 text-base font-extrabold" style={{ color: "var(--tws-ink)" }}>Lessons banner</h2>
          <p className="m-0 text-sm" style={muted}>Show lessons from past builds in a small scrolling strip at the top of the pages you tick. Only you see your choice.</p>
          {pages === null ? <p className="m-0 text-sm" style={muted}>Loading…</p> : (
            <fieldset className="m-0 p-0 border-0 flex flex-col gap-2">
              <legend className="sr-only">Pages to show the banner on</legend>
              {BANNER_PAGES.map(p => (
                <label key={p.key} className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: "var(--tws-ink)" }}>
                  <input type="checkbox" checked={pages.includes(p.key)} onChange={() => toggle(p.key)} className="w-4 h-4" style={{ accentColor: "var(--tws-char)" }} />
                  {p.label}
                </label>
              ))}
            </fieldset>
          )}
        </section>
      </div>
    </>
  );
}
