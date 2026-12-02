"use client";

// The lessons banner (end of build recap): a quiet strip that scrolls lessons from past builds
// across the top of the space pages a person has ticked on the Lessons page. With reduced motion
// it shows one lesson at a time instead of scrolling.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { bannerPageFor } from "@/lib/buildLessons";

type Data = { pages: string[]; lessons: { id: number; text: string; job: string }[] };

export default function LessonBanner({ slug }: { slug: string }) {
  const pathname = usePathname() ?? "";
  const page = bannerPageFor(pathname, slug);
  const [data, setData] = useState<Data | null>(null);
  const [i, setI] = useState(0);
  const [still, setStill] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!page) return;
    let gone = false;
    fetch(`/api/spaces/${slug}/lesson-banner`).then(r => (r.ok ? r.json() : null)).then(d => { if (!gone && d) setData(d); }).catch(() => {});
    return () => { gone = true; };
  }, [slug, page]);
  useEffect(() => { setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    if (!still || !data?.lessons.length) return;
    const t = setInterval(() => setI(n => (n + 1) % data.lessons.length), 12000);
    return () => clearInterval(t);
  }, [still, data]);

  if (!page || !data || !data.pages.includes(page) || !data.lessons.length) return null;
  const items = data.lessons.map(l => `${l.text} (${l.job})`);
  const seconds = Math.max(30, items.join(" ").length / 6);
  return (
    <aside aria-label="Lessons from past builds" className="flex items-center gap-3 px-4 sm:px-10 py-1.5 text-[13px] overflow-hidden"
      style={{ background: "var(--tws-tint)", color: "var(--tws-soft-ink, var(--tws-ink))", borderBottom: "1px solid var(--tws-line)" }}>
      <Link href={`/spaces/${slug}/lessons`} className="shrink-0 font-bold no-underline" style={{ color: "var(--tws-accent-ink)" }}>Lesson</Link>
      {still ? (
        <p className="m-0 min-w-0 truncate" title={items[i % items.length]}>{items[i % items.length]}</p>
      ) : (
        <div className="relative flex-1 min-w-0 overflow-hidden" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
          <p className="m-0 whitespace-nowrap inline-block lesson-scroll" style={{ animationDuration: `${seconds}s`, animationPlayState: paused ? "paused" : "running" }}>
            {items.map((t, n) => <span key={n} className="pr-16">{t}</span>)}
          </p>
          <style>{`.lesson-scroll{padding-left:100%;animation-name:lesson-scroll;animation-timing-function:linear;animation-iteration-count:infinite}@keyframes lesson-scroll{from{transform:translateX(0)}to{transform:translateX(-100%)}}`}</style>
        </div>
      )}
    </aside>
  );
}
