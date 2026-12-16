// Apps development stage 9 (16 Dec 2026): a PSG app's public status page, e.g. /status/ticketnest. No sign-in.
// Only apps with "Public status page" ticked (Ticketnest to start). Shows up or down, the last 90 days and the
// incidents marked public (what went wrong, times and the fix, never the cause or error details). No PSG branding:
// it carries the app's own name and colour.
import { notFound } from "next/navigation";
import { publicStatus } from "@/lib/devHealth";
import { dayBars, lengthText, uptimePct } from "@/lib/devHealthCore";
import { dayText, initialsFor } from "@/lib/devAppsCore";

export const dynamic = "force-dynamic";

const find = (key: string) => (/^[a-z0-9-]{2,40}$/.test(key) ? publicStatus(key) : Promise.resolve(null));

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const s = await find((await params).key).catch(() => null);
  return { title: s ? `${s.name} status` : "Status", robots: { index: false } };
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const s = await find((await params).key);
  if (!s) notFound();
  const bars = dayBars(s.days, s.today, 90);
  const pct = uptimePct(s.days);
  const ongoing = s.incidents.find(i => !i.endedAt);
  const headline = s.state === "down" || ongoing
    ? { text: `${s.name} is having problems`, sub: "We know and we're working on it.", colour: "#C0392B", bg: "#FDECEA" }
    : s.state === "up"
      ? { text: "All working normally", sub: s.checkedAt ? `Checked every 2 minutes. Last check ${when(s.checkedAt)}.` : "Checked every 2 minutes.", colour: "#1E8E5A", bg: "#E7F6EE" }
      : { text: "Status not available yet", sub: "Checks haven't started for this service.", colour: "#5A6488", bg: "#EEF1F8" };
  const colour = { none: "#DDE2EE", good: "#3FB37F", some: "#E3A73B", down: "#E5534B" } as const;

  return (
    <main className="min-h-screen px-4 py-10" style={{ background: "#F4F6FC", color: "#0a193d" }}>
      <div className="w-full max-w-2xl mx-auto space-y-5">
        <header className="flex items-center gap-3">
          {s.iconUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={s.iconUrl} alt="" width={44} height={44} className="rounded-xl" />
            : <span aria-hidden className="w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-white" style={{ background: s.colour ?? "#22307A" }}>{initialsFor(s.name, s.initials)}</span>}
          <div>
            <h1 className="text-2xl font-extrabold m-0">{s.name} status</h1>
            {s.url && <a href={s.url} className="text-sm no-underline" style={{ color: "#3B5BDB" }}>{s.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a>}
          </div>
        </header>

        <section className="rounded-2xl p-5 border" style={{ background: headline.bg, borderColor: headline.colour }} aria-live="polite">
          <div className="flex items-center gap-2">
            <span aria-hidden className="inline-block w-3 h-3 rounded-full" style={{ background: headline.colour }} />
            <strong className="text-lg" style={{ color: headline.colour }}>{headline.text}</strong>
          </div>
          <p className="m-0 mt-1 text-sm" style={{ color: "#3D4766" }}>{headline.sub}</p>
        </section>

        <section className="rounded-2xl bg-white border border-[#E1E6F5] p-5">
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-base font-bold m-0">Last 90 days</h2>
            <span className="text-sm" style={{ color: "#5A6488" }}>{pct === null ? "No checks yet" : `${pct}% up`}</span>
          </div>
          <div className="flex gap-[2px] items-end h-9" role="img" aria-label={pct === null ? "No checks yet" : `${pct}% up over the last 90 days`}>
            {bars.map(b => <span key={b.day} title={`${dayText(b.day, true)}: ${b.pct === null ? "no data" : `${b.pct}% up`}`} className="flex-1 h-full rounded-sm" style={{ background: colour[b.level], minWidth: 2 }} />)}
          </div>
          <div className="flex justify-between text-xs mt-1" style={{ color: "#5A6488" }}><span>90 days ago</span><span>Today</span></div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E1E6F5] p-5">
          <h2 className="text-base font-bold m-0 mb-2">Incidents</h2>
          {!s.incidents.length ? <p className="m-0 text-sm" style={{ color: "#5A6488" }}>No incidents in the last 90 days.</p> : (
            <ul className="m-0 p-0 list-none">
              {s.incidents.map(i => (
                <li key={i.id} className="border-t border-[#E1E6F5] py-3 first:border-t-0">
                  <div className="font-semibold">{i.title}{!i.endedAt && <span className="ml-2 text-xs font-bold px-1.5 py-0.5 rounded" style={{ background: "#FDECEA", color: "#C0392B" }}>Ongoing</span>}</div>
                  <div className="text-sm" style={{ color: "#5A6488" }}>{when(i.startedAt)}{i.endedAt ? ` · lasted ${lengthText(new Date(i.endedAt).getTime() - new Date(i.startedAt).getTime())}` : ""}</div>
                  {i.fix && <p className="m-0 mt-1 text-sm">{i.fix}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
