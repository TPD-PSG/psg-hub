"use client";

// The samples library: every scenic sample image from the workshop's builds, to browse by tag or
// search, with the recipe and method behind each (staff only). Approved samples are marked.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { SpaceTheme } from "@/lib/spaces";
import { card, muted, input, label as lbl, pageHeader } from "@/lib/twsUi";

export type LibraryData = {
  space: SpaceTheme; total: number; tags: { tag: string; count: number }[];
  images: { id: number; round: number; caption: string | null; tags: string[]; url: string; approved: boolean; createdAt: string;
    sample: { id: number; name: string; recipe: string | null; method: string | null; status: string; part: { label: string } | null; job: { id: number; number: string; title: string } } }[];
};

export default function SamplesLibrary({ initial, tag, q: q0 }: { initial: LibraryData; tag: string; q: string }) {
  const router = useRouter();
  const base = `/spaces/${initial.space.slug}`;
  const [q, setQ] = useState(q0);
  const [open, setOpen] = useState<number | null>(null);
  const go = (t: string, query: string) => { const p = new URLSearchParams({ ...(t ? { tag: t } : {}), ...(query ? { q: query } : {}) }).toString(); router.push(`${base}/samples${p ? `?${p}` : ""}`); };
  const d = initial;
  return (
    <>
      <header style={pageHeader} className="px-4 sm:px-10 pt-5 pb-6 flex flex-col gap-2">
        <div className="text-[13px]" style={muted}><Link href={base} style={{ color: "var(--tws-accent-ink)" }}>{d.space.name}</Link> › Samples</div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: "36px", fontWeight: 800 }}>Samples</h1>
        <span className="text-sm" style={muted}>Every scenic sample from the builds, with its recipe and method. Tag images on a build&apos;s Scenic Sampling page.</span>
      </header>
      <div className="px-4 sm:px-10 pt-6 pb-10 flex flex-col gap-4">
        <form onSubmit={e => { e.preventDefault(); go(tag, q.trim()); }} className="flex gap-2 flex-wrap items-end">
          <div className="flex-1 min-w-[200px]"><label style={lbl} htmlFor="sl-q">Search</label><input id="sl-q" style={input} value={q} onChange={e => setQ(e.target.value)} placeholder="Sample, build, recipe, tag" /></div>
          <button type="submit" className="px-4 py-2 text-sm font-bold" style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" }}>Search</button>
        </form>
        {d.tags.length > 0 && (
          <div className="flex gap-1.5 flex-wrap" aria-label="Tags">
            <button type="button" onClick={() => go("", q0)} aria-pressed={!tag} className="px-2.5 py-1 text-xs font-semibold" style={!tag ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { border: "1px solid var(--tws-line)" }}>All</button>
            {d.tags.map(t => <button key={t.tag} type="button" onClick={() => go(tag === t.tag ? "" : t.tag, q0)} aria-pressed={tag === t.tag} className="px-2.5 py-1 text-xs font-semibold"
              style={tag === t.tag ? { background: "var(--tws-char)", color: "var(--tws-on-char, #fff)" } : { border: "1px solid var(--tws-line)" }}>{t.tag} · {t.count}</button>)}
          </div>
        )}
        <section style={card} className="flex flex-col gap-3" aria-label="Sample images">
          <span className="text-sm" style={muted}>{d.total} image{d.total === 1 ? "" : "s"}{tag ? ` tagged “${tag}”` : ""}{q0 ? ` matching “${q0}”` : ""}{d.total > d.images.length ? ` (showing the latest ${d.images.length})` : ""}</span>
          {d.images.length === 0 ? <p className="text-sm m-0" style={muted}>No samples yet.</p> : (
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
              {d.images.map(i => (
                <figure key={i.id} className="m-0 flex flex-col" style={{ background: "var(--tws-ground)", outline: i.approved ? "3px solid var(--tws-accent)" : undefined }}>
                  <button type="button" onClick={() => setOpen(open === i.id ? null : i.id)} aria-expanded={open === i.id} className="p-0 text-left">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private images served by the Hub */}
                    <img src={i.url} alt={i.caption ?? i.sample.name} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover" }} />
                  </button>
                  <figcaption className="text-xs px-2 py-1.5 flex flex-col gap-0.5">
                    <strong>{i.approved ? "✓ " : ""}{i.sample.name}</strong>
                    <Link href={`${base}/jobs/${i.sample.job.id}/stage/sampling`} style={{ color: "var(--tws-accent-ink)" }}>{i.sample.job.title}{i.sample.part ? ` · ${i.sample.part.label}` : ""}</Link>
                    {i.tags.length > 0 && <span style={muted}>{i.tags.join(", ")}</span>}
                    {open === i.id && <span className="mt-1 whitespace-pre-wrap"><strong>Recipe:</strong> {i.sample.recipe ?? "—"}<br /><strong>Method:</strong> {i.sample.method ?? "—"}</span>}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
