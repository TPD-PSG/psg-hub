"use client";
// Marketing › Overview (6 Dec 2026). Real figures only: the 30-day tiles wait for phase 2 (platform
// metrics, leads, Sage, Search Console) and say so rather than showing made-up numbers.
import { useEffect, useState } from "react";
import { CONNECTION, POST_STATUSES, channelShort } from "@/lib/marketingCore";
import { card, eyebrow, muted, type MarketingTab, type Overview } from "./marketingTypes";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TILES = [
  { label: "Reach", why: "Once LinkedIn and Meta are connected" },
  { label: "Engagement", why: "Once LinkedIn and Meta are connected" },
  { label: "Leads", why: "Phase 2: leads into BD & Revenue" },
  { label: "Ad spend → sales", why: "Phase 2: Google Ads, Sage and Shopify" },
  { label: "Avg Google position", why: "Phase 2: Google Search Console" },
];

export default function OverviewTab({ initial, onOpen }: { initial: Overview | null; onOpen: (t: MarketingTab) => void }) {
  const [d, setD] = useState<Overview | null>(initial);
  useEffect(() => {
    if (initial) return;
    fetch("/api/marketing/overview").then(r => (r.ok ? r.json() : null)).then(x => { if (x) setD(x); }).catch(() => {});
  }, [initial]);

  const start = d ? new Date(d.weekStart) : null;
  const byDay = DAYS.map((_, i) => (d?.week ?? []).filter(p => p.scheduledAt && (new Date(p.scheduledAt).getDay() + 6) % 7 === i));
  const drafts = (d?.counts.draft ?? 0) + (d?.counts.sent_back ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <h2 className="text-lg font-semibold text-white">Progress · last 30 days</h2>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          {TILES.map(t => (
            <div key={t.label} className="border p-4" style={card}>
              <div className="text-sm" style={muted}>{t.label}</div>
              <div className="text-2xl font-bold text-white mt-1">—</div>
              <div className="text-xs mt-1" style={muted}>{t.why}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <div className="border p-5 space-y-3" style={{ backgroundColor: "rgba(37,99,235,0.18)", borderColor: "rgba(96,165,250,0.35)" }}>
          <div className={eyebrow} style={{ color: "#bfdbfe" }}>Awaiting your approval</div>
          <h3 className="text-xl font-bold text-white">No batch yet</h3>
          <p className="text-sm" style={{ color: "#dbeafe" }}>
            Once the bot is on, it makes next week&apos;s batch every Thursday night and emails the approver on Friday morning. Nothing is posted until a batch is approved.
          </p>
          {drafts > 0 && (
            <button onClick={() => onOpen("posts")} className="text-sm px-4 py-2 font-medium bg-white" style={{ color: "#0b1437" }}>
              {drafts} draft{drafts === 1 ? "" : "s"} waiting
            </button>
          )}
        </div>

        <div className="border p-5" style={card}>
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h3 className="font-semibold text-white">Scheduled this week</h3>
            {start && <span className="text-xs" style={muted}>w/c {start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-xs">
            {DAYS.map((day, i) => (
              <div key={day} className="min-w-0">
                <div className="mb-1.5" style={muted}>{day}</div>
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
            {(d?.week.length ?? 0) === 0 ? "Nothing planned for this week yet. " : ""}SocialPilot keeps running alongside until direct posting has worked for a month.
          </p>
        </div>
      </div>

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
        <p className="text-xs mt-3" style={muted}>Grey = not connected yet. Accounts are connected when direct posting is built (stage 1e).</p>
      </div>
    </div>
  );
}
