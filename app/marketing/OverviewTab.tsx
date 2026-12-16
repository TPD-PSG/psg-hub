"use client";
// Marketing › Overview (6 Dec 2026; the bot's batch, ideas and briefs added in stage 1c). Real figures only: tiles still waiting
// for their source (platform metrics, Sage) say so rather than showing made-up numbers. Leads from stage 2e.
import { useEffect, useState } from "react";
import { CONNECTION, POST_STATUSES, channelShort } from "@/lib/marketingCore";
import { alertDialog } from "@/components/Dialogs";
import { change } from "@/lib/marketingReportsCore";
import { moved } from "@/lib/marketingSeoCore";
import { card, muted, type MarketingTab, type Overview } from "./marketingTypes";
import { BatchCard, IdeasAndBriefs } from "./BotPanel";
import SwitchOverCard from "./SwitchOverCard";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// Stage 2a: real figures where there are any; the rest say which stage brings them
const TILES: { label: string; key?: "reach" | "engagement" | "clicks" | "posted" | "leads" | "adSpend" | "position"; why: string }[] = [
  { label: "Posts published", key: "posted", why: "Sent by the Hub" },
  { label: "Reach", key: "reach", why: "Once LinkedIn and Meta are connected" },
  { label: "Engagement", key: "engagement", why: "Once LinkedIn and Meta are connected" },
  { label: "Leads", key: "leads", why: "Website form, enquiries inbox and typed in" },
  { label: "Google Ads spend (£)", key: "adSpend", why: "Once Google Ads is connected (Ads tab)" },
  { label: "Avg Google position", key: "position", why: "Once Google Search Console is connected (SEO tab)" },
];

export default function OverviewTab({ admin, initial, onOpen }: { admin: boolean; initial: Overview | null; onOpen: (t: MarketingTab) => void }) {
  const [d, setD] = useState<Overview | null>(initial);
  const [running, setRunning] = useState(false);
  const reload = () => fetch("/api/marketing/overview").then(r => (r.ok ? r.json() : null)).then(x => { if (x) setD(x); }).catch(() => {});
  useEffect(() => {
    if (initial) return;
    reload();
  }, [initial]);
  // Send approved posts whose time has come now, instead of waiting for the five-minute check
  async function postDue() {
    setRunning(true);
    const r = await fetch("/api/marketing/run", { method: "POST" });
    const x = await r.json().catch(() => ({}));
    setRunning(false);
    await alertDialog(r.ok ? `Posted ${x.posted ?? 0}, failed ${x.failed ?? 0}, waiting ${x.waiting ?? 0}.` : x.error ?? "Couldn't run posting");
    reload();
  }
  const problems = d?.problems ?? [];

  const start = d ? new Date(d.weekStart) : null;
  const byDay = DAYS.map((_, i) => (d?.week ?? []).filter(p => p.scheduledAt && (new Date(p.scheduledAt).getDay() + 6) % 7 === i));

  return (
    <div className="space-y-6">
      {(problems.length > 0 || admin) && (
        <div className="border p-4 text-sm space-y-2" style={{ ...card, borderLeft: `3px solid ${problems.some(p => p.status === "failed") ? "#ef4444" : problems.length ? "#f59e0b" : "#10b981"}` }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-white">{problems.length ? `${problems.length} post${problems.length === 1 ? "" : "s"} not gone out` : "Posting: nothing stuck"}</span>
            {admin && <button disabled={running} onClick={postDue} className="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50">{running ? "Posting…" : "Post due now"}</button>}
          </div>
          {problems.map(p => (
            <button key={p.id} onClick={() => onOpen("posts")} className="block w-full text-left">
              <span className={p.status === "failed" ? "text-red-400" : "text-amber-400"}>{p.status === "failed" ? "Failed" : "Waiting"}</span>
              <span className="text-white"> · {p.brand?.name ? `${p.brand.name} · ` : ""}{channelShort(p.channel)} · {p.title}</span>
              {p.lastError && <span className="block text-xs" style={muted}>{p.lastError}</span>}
            </button>
          ))}
        </div>
      )}
      <div>
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <h2 className="text-lg font-semibold text-white">Progress · last 30 days</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          {TILES.map(t => {
            const pos = t.key === "position" ? d?.tiles?.position : null;
            const v: [number, number] | null = pos ? (pos.now == null ? null : [pos.now, pos.before ?? 0]) : t.key === "leads" ? d?.tiles?.leads ?? null : t.key === "adSpend" ? d?.tiles?.adSpend ?? null : t.key && t.key !== "position" && d?.tiles && (t.key === "posted" || d.tiles.hasMetrics) ? d.tiles[t.key] : null;
            const ch = pos ? moved(pos.now, pos.before) : v ? change(v[0], v[1]) : "";
            return (
              <div key={t.label} className={`border p-4${t.key === "leads" || t.key === "adSpend" ? " cursor-pointer" : ""}`} style={card} onClick={t.key === "leads" ? () => onOpen("campaigns") : t.key === "adSpend" ? () => onOpen("ads") : undefined}>
                <div className="text-sm" style={muted}>{t.label}</div>
                <div className="text-2xl font-bold text-white mt-1">{v ? v[0].toLocaleString("en-GB") : "—"}</div>
                <div className="text-xs mt-1" style={muted}>{t.key === "adSpend" && d?.tiles?.adSales != null ? `£${d.tiles.adSales.toLocaleString("en-GB")} of online sales from ads` : v ? (pos ? (ch ? `${ch} on the week before` : "Tracked keywords, latest week") : ch ? `${ch} on the 30 days before` : "Last 30 days") : t.why}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <BatchCard admin={admin} onOpen={onOpen} />

        <div className="border p-5" style={card}>
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="font-semibold text-white">Scheduled this week</h3>
            {start && <span className="text-xs" style={muted}>w/c {start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-xs">
            {DAYS.map((day, i) => (
              <div key={day} className="min-w-0">
                {/* Today (10 Dec 2026) */}
                {start && new Date(start.getTime() + i * 86_400_000).toDateString() === new Date().toDateString()
                  ? <div className="mb-1.5"><span className="px-1.5 rounded-full font-bold" style={{ background: "#f8fafc", color: "#0a1941" }} aria-current="date" title="Today">{day}</span></div>
                  : <div className="mb-1.5" style={muted}>{day}</div>}
                <div className="space-y-1">
                  {byDay[i].map(p => {
                    const st = POST_STATUSES.find(s => s.key === p.status);
                    return (
                      <div key={p.id} title={`${p.brand?.name ?? ""} · ${p.title} (${st?.label ?? p.status})`} className="px-1.5 py-1 truncate text-white" style={{ backgroundColor: "rgba(37,99,235,0.35)", borderLeft: `3px solid ${p.brand?.color ?? "#60a5fa"}` }}>
                        {channelShort(p.channel)}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs mt-4" style={muted}>
            {(d?.week.length ?? 0) === 0 ? "Nothing planned for this week yet." : ""}
          </p>
        </div>
      </div>

      <SwitchOverCard />

      <IdeasAndBriefs />

      <div className="border p-5" style={card}>
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="font-semibold text-white">Brands and their channels</h3>
          <button onClick={() => onOpen("brands")} className="text-xs text-blue-400 hover:text-blue-300">Brands, budgets &amp; approvers</button>
        </div>
        <div className="grid md:grid-cols-3 gap-3">
          {(d?.brands ?? []).map(b => (
            <div key={b.id} className="p-3" style={{ backgroundColor: "rgba(255,255,255,0.03)", borderTop: `3px solid ${b.color ?? "#60a5fa"}` }}>
              <div className="font-medium text-white text-sm">{b.name}</div>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {b.channels.length === 0 && <span className="text-xs" style={muted}>No channels yet</span>}
                {b.channels.map(c => (
                  <span key={c.platform} className="text-xs px-2 py-0.5" style={{ backgroundColor: "rgba(255,255,255,0.06)", color: CONNECTION[c.status]?.color ?? "#9ca3af" }} title={CONNECTION[c.status]?.label}>
                    {channelShort(c.platform)}{c.status === "connected" ? " ✓" : ""}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs mt-3" style={muted}>Grey = not connected yet. An admin connects a brand&apos;s accounts on Brands, budgets &amp; approvers.</p>
      </div>
    </div>
  );
}
