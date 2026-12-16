"use client";

// Apps development (15 Dec 2026), stage 1: the all-apps board (by stage, drag to move; or by group), a group's
// page and an app's page with its tabs (Overview first). Data arrives with the page; changes go to /api/apps/dev.
import Link from "next/link";
import Image from "next/image";
import { useMemo, useState } from "react";
import { ArrowRight, ExternalLink, Pin, PinOff, Pencil } from "lucide-react";
import { fmtTime } from "@/lib/format";
import { DEV_GROUPS, DEV_STAGES, groupLabel, linksFor, nextStage, stageLabel, type DevAppView, type DevGroup, type DevStage, type RoadmapItemView, type WorkItemView, type ReportView, type ReleaseView, type AppRevenueView, type CostLineView, type DomainView, type LaunchItemView, type NumbersView, launchProgress, pounds, revenueMonthly, reportOpen, weekText, workLabel } from "@/lib/devAppsCore";
import { RoadmapTab } from "@/components/apps/DevRoadmap";
import { WorkTab } from "@/components/apps/DevWork";
import { ReleasesTab } from "@/components/apps/DevReports";
import { LaunchTab } from "@/components/apps/DevLaunch";
import { NumbersTab } from "@/components/apps/DevNumbers";
import { RulesTab } from "@/components/apps/DevRules";
import { HealthTab } from "@/components/apps/DevHealth";
import { LinksPanel } from "@/components/apps/DevIdeas";
import { AskClaude } from "@/components/apps/DevClaude";
import { sidesFor, type AppLinkView } from "@/lib/devIdeasCore";
import type { HealthTabView } from "@/lib/devHealthCore";
import type { RulesView } from "@/lib/devRulesCore";
import { Panel, SidePanel, Tile, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, inputCls, inputStyle, muted, bad } from "@/components/apps/AppsUi";

// ── Small pieces ──────────────────────────────────────────────────────────────────────────────────────────
export function AppIcon({ app, size = 40 }: { app: Pick<DevAppView, "name" | "iconUrl" | "initials">; size?: number }) {
  const radius = Math.round(size * 0.21);
  if (app.iconUrl?.endsWith("/psg-logo.png")) {
    // PSG's own logo sits on white, as everywhere else in the Hub
    return <span className="inline-flex items-center justify-center shrink-0 bg-white" style={{ width: size, height: size, borderRadius: radius }}>
      <Image src={app.iconUrl} alt={`${app.name} logo`} width={Math.round(size * 0.75)} height={Math.round(size * 0.5)} className="object-contain" />
    </span>;
  }
  if (app.iconUrl) return <Image src={app.iconUrl} alt={`${app.name} icon`} width={size} height={size} className="shrink-0 object-cover" style={{ borderRadius: radius, width: size, height: size }} />;
  return (
    <span role="img" aria-label={`${app.name} (icon to come)`} className="inline-flex items-center justify-center shrink-0 font-extrabold"
      style={{ width: size, height: size, borderRadius: radius, background: "#2A3266", border: "1px dashed #C9D2F0", color: "#C9D2F0", fontSize: Math.max(11, Math.round(size * 0.32)) }}>{app.initials}</span>
  );
}

export function StageChip({ stage }: { stage: string }) {
  const s = DEV_STAGES.find(x => x.key === stage) ?? DEV_STAGES[0];
  return <span className="inline-block px-2.5 py-0.5 text-xs font-bold whitespace-nowrap rounded" style={{ background: s.bg, color: s.tone }}>{s.label}</span>;
}

async function saveApp(key: string, body: Record<string, unknown>): Promise<DevAppView> {
  const res = await fetch(`/api/apps/dev/${key}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.app) throw new Error(typeof json?.error === "string" ? json.error : "Couldn't save");
  return json.app as DevAppView;
}

function AppCard({ app, href, draggable, onDragStart, extra }: { app: DevAppView; href: string; draggable?: boolean; onDragStart?: (e: React.DragEvent) => void; extra?: React.ReactNode }) {
  return (
    <div draggable={draggable} onDragStart={onDragStart} className="rounded-lg border px-3 py-2.5 flex gap-2.5 items-start" style={{ background: "#13205E", borderColor: "var(--psg-card-border)", cursor: draggable ? "grab" : undefined }}>
      <AppIcon app={app} />
      <div className="min-w-0 flex-1">
        <Link href={href} className="font-bold text-white no-underline hover:underline text-sm">{app.name}</Link>
        <span className="block text-[11px] mt-0.5" style={muted}>{app.tagline}{app.target ? ` · ${app.target}` : ""}</span>
        <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">{extra ?? <StageChip stage={app.stage} />}</div>
      </div>
    </div>
  );
}

// ── All apps ──────────────────────────────────────────────────────────────────────────────────────────────
export function AllAppsBoard({ initial, canManage, base, money, legalGaps = [] }: { initial: DevAppView[]; canManage: boolean; base: string; money?: { costs: number; missing: number; open: number; urgent: number }; legalGaps?: { key: string; name: string; gaps: string[] }[] }) {
  const [apps, setApps] = useState(initial);
  const [view, setView] = useState<"stage" | "group">("stage");
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const href = (a: DevAppView) => `${base}/apps/app/${a.key}`;
  const launching = apps.filter(a => a.stage === "launching");
  const live = apps.filter(a => a.stage === "live");
  const psgCount = apps.filter(a => a.group === "psg").length;

  async function move(key: string, stage: DevStage) {
    const was = apps.find(a => a.key === key);
    if (!was || was.stage === stage) return;
    setError(null);
    setMoving(key);
    setApps(list => list.map(a => a.key === key ? { ...a, stage } : a));
    try {
      const saved = await saveApp(key, { stage });
      setApps(list => list.map(a => a.key === key ? saved : a));
    } catch (e) {
      setApps(list => list.map(a => a.key === key ? was : a));
      setError(`${was.name}: ${e instanceof Error ? e.message : "couldn't move it"}`);
    } finally { setMoving(null); }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0">All apps</h1>
          <p className="text-sm m-0 mt-1" style={muted}>The PSG app family: every app from idea to live.{canManage ? " Drag an app to another stage to move it." : ""}</p>
        </div>
        <div role="group" aria-label="Show apps by" className="inline-flex rounded-lg border overflow-hidden" style={{ borderColor: "var(--psg-card-border)" }}>
          {(["stage", "group"] as const).map(v => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="px-3 py-1.5 text-sm font-semibold"
              style={view === v ? { background: "#C9D2F0", color: "#000C3B" } : { color: "#C9D2F0" }}>By {v}</button>
          ))}
        </div>
      </header>
      <div className={`grid grid-cols-2 gap-3 ${money ? "lg:grid-cols-3 xl:grid-cols-6" : "lg:grid-cols-4"}`}>
        <Tile label="Apps" value={apps.length} sub={`${apps.length - psgCount} apps + ${psgCount} PSG products`} />
        <Tile label="Launching" value={launching.length} sub={launching.map(a => a.name).join(", ") || "none"} />
        <Tile label="Live" value={live.length} sub={live.map(a => a.name).join(", ") || "none"} />
        <Tile label="Being built" value={apps.filter(a => a.stage === "building").length} sub={apps.filter(a => a.stage === "building").map(a => a.name).join(", ") || "none"} />
        {money && <Tile label="Open bugs and feedback" value={money.open} sub={money.urgent ? `${money.urgent} urgent` : "none urgent"} />}
        {money && <Tile label="App costs a month" value={pounds(money.costs)} sub={money.missing ? `${money.missing} subscription${money.missing > 1 ? "s" : ""} with no cost yet` : "from Software & subscriptions"} />}
      </div>
      {legalGaps.length > 0 && (
        <section className="rounded-xl border px-4 py-3 text-sm" style={card} aria-label="Legal documents missing">
          <strong className="text-white">Legal documents missing: </strong>
          {legalGaps.map((g, i) => <span key={g.key}>{i ? "; " : ""}<Link href={`${base}/apps/app/${g.key}?tab=rules`} className="font-semibold no-underline" style={{ color: "#C9D2F0" }}>{g.name}</Link> <span style={bad}>{g.gaps.map(x => x.replace(" not written yet", "")).join(", ")}</span></span>)}
        </section>
      )}
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}
      {view === "stage" ? (
        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 items-start">
          {DEV_STAGES.map(s => {
            const inStage = apps.filter(a => a.stage === s.key);
            return (
              <section key={s.key} aria-label={s.label} className="rounded-xl border p-3 flex flex-col gap-2 min-w-0"
                style={{ ...card, outline: overStage === s.key ? "2px dashed #C9D2F0" : undefined }}
                onDragOver={canManage ? e => { if (dragKey) { e.preventDefault(); setOverStage(s.key); } } : undefined}
                onDragLeave={canManage ? () => setOverStage(o => (o === s.key ? null : o)) : undefined}
                onDrop={canManage ? e => { e.preventDefault(); setOverStage(null); const k = dragKey ?? e.dataTransfer.getData("text/plain"); setDragKey(null); if (k) void move(k, s.key); } : undefined}>
                <div className="flex justify-between text-xs font-extrabold" style={{ color: "#9FB0F0" }}><span>{s.label}</span><span>{inStage.length}</span></div>
                {inStage.length === 0 && <p className="text-xs m-0 py-2" style={muted}>None</p>}
                {inStage.map(a => (
                  <AppCard key={a.key} app={a} href={href(a)} draggable={canManage && moving !== a.key}
                    onDragStart={e => { setDragKey(a.key); e.dataTransfer.setData("text/plain", a.key); e.dataTransfer.effectAllowed = "move"; }}
                    extra={canManage ? (
                      // Keyboard and phone way to move it (dragging needs a mouse)
                      <label className="text-[11px]" style={muted}>
                        <select aria-label={`Move ${a.name} to`} value={a.stage} disabled={moving === a.key} onChange={e => void move(a.key, e.target.value as DevStage)} className="rounded border text-xs font-bold px-1.5 py-0.5"
                          style={{ background: DEV_STAGES.find(x => x.key === a.stage)?.bg, color: DEV_STAGES.find(x => x.key === a.stage)?.tone, borderColor: "transparent" }}>
                          {DEV_STAGES.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
                        </select>
                      </label>
                    ) : null} />
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-4 items-start">
          {DEV_GROUPS.map(g => {
            const inGroup = apps.filter(a => a.group === g.key);
            return (
              <section key={g.key} aria-label={g.label} className="rounded-xl border p-3 flex flex-col gap-2 min-w-0" style={card}>
                <div className="flex justify-between text-xs font-extrabold" style={{ color: "#9FB0F0" }}>
                  <Link href={`${base}/apps/group/${g.key}`} className="no-underline hover:underline" style={{ color: "#9FB0F0" }}>{g.label}</Link><span>{inGroup.length}</span>
                </div>
                {inGroup.map(a => <AppCard key={a.key} app={a} href={href(a)} />)}
              </section>
            );
          })}
        </div>
      )}
      <p className="text-xs m-0" style={muted}>Grouped as in the PSG app family summary. Coming next: roadmaps, work, the dev schedule, bugs and app costs.</p>
    </div>
  );
}

// ── A group ───────────────────────────────────────────────────────────────────────────────────────────────
export function GroupView({ group, apps, base, now = [], appLinks }: { group: DevGroup; apps: DevAppView[]; base: string; now?: RoadmapItemView[]; appLinks?: AppLinkView[] }) {
  const g = DEV_GROUPS.find(x => x.key === group)!;
  const inGroup = apps.filter(a => a.group === group);
  const byKey = useMemo(() => new Map(apps.map(a => [a.key, a])), [apps]);
  const keys = new Set(inGroup.map(a => a.key));
  // Links touching this group's apps, each once
  const links = inGroup.flatMap(a => (appLinks ? sidesFor(a.key, appLinks) : linksFor(a.key)).filter(l => l.dir === "out" || !keys.has(l.other)).map(l => ({ a, ...l })));
  return (
    <div className="space-y-5">
      <header>
        <Link href={`${base}/apps/all`} className="text-xs no-underline" style={muted}>← All apps</Link>
        <h1 className="text-2xl font-bold text-white m-0 mt-1">{g.label}</h1>
        <p className="text-sm m-0 mt-1" style={muted}>{g.blurb} · {inGroup.length} app{inGroup.length === 1 ? "" : "s"}</p>
      </header>
      <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3">
        {inGroup.map(a => (
          <Link key={a.key} href={`${base}/apps/app/${a.key}`} className="rounded-xl border p-4 flex gap-3 no-underline hover:brightness-110" style={card}>
            <AppIcon app={a} size={56} />
            <div className="min-w-0">
              <div className="font-bold text-white">{a.name}</div>
              <div className="text-xs mt-0.5" style={muted}>{a.whatItDoes ?? a.tagline}</div>
              <div className="mt-2 flex flex-wrap gap-2 items-center"><StageChip stage={a.stage} />{a.target && <span className="text-xs" style={muted}>{a.target}</span>}</div>
              <div className="text-xs mt-2" style={{ color: "#C9D2F0" }}>Next: {a.nextMilestone ?? <span style={muted}>no milestone set</span>}</div>
            </div>
          </Link>
        ))}
      </div>
      <Panel title="Group roadmap: Now" note="What each app in the group is working on now. Open an app for its full roadmap.">
        <div className="grid gap-3 md:grid-cols-2">
          {inGroup.map(a => {
            const list = now.filter(i => i.appId === a.id).sort((x, y) => x.sortOrder - y.sortOrder);
            return (
              <div key={a.key} className="border-t pt-2" style={{ borderColor: "var(--psg-card-border)" }}>
                <Link href={`${base}/apps/app/${a.key}?tab=roadmap`} className="flex items-center gap-2 font-bold text-white no-underline hover:underline text-sm"><AppIcon app={a} size={22} />{a.name}</Link>
                {list.length === 0 ? <p className="text-xs m-0 mt-1" style={muted}>Nothing in Now{a.whiteboardUrl && !a.roadmapMovedAt ? " (roadmap still on its Whiteboard)" : ""}</p>
                  : <ul className="m-0 mt-1 pl-4 text-xs text-white space-y-0.5">{list.map(i => <li key={i.id}>{i.title}</li>)}</ul>}
              </div>
            );
          })}
        </div>
      </Panel>
      <Panel title="How they connect" note={links.length ? undefined : "No links to other apps yet."}>
        <ul className="m-0 p-0 list-none">
          {links.map((l, i) => {
            const other = byKey.get(l.other);
            const [from, to] = l.dir === "out" ? [l.a.name, other?.name ?? l.other] : [other?.name ?? l.other, l.a.name];
            return <li key={i} className="py-2 text-sm border-t" style={{ borderColor: "var(--psg-card-border)" }}><strong className="text-white">{from} → {to}</strong> <span style={muted}>{l.note}</span></li>;
          })}
        </ul>
      </Panel>
    </div>
  );
}

// ── An app ────────────────────────────────────────────────────────────────────────────────────────────────
export const APP_TABS = [
  { key: "overview", label: "Overview" },
  { key: "roadmap", label: "Roadmap", stage: 2 },
  { key: "work", label: "Work", stage: 3 },
  { key: "releases", label: "Releases and feedback", stage: 5 },
  { key: "numbers", label: "Numbers", stage: 7 },
  { key: "rules", label: "Rules and brand", stage: 8 },
  { key: "launch", label: "Launch and money", stage: 6 },
  { key: "health", label: "Health", stage: 9 },
] as const;
export type HistoryLine = { id: number; at: string; who: string; source: string; detail: string };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="flex justify-between gap-3 border-t py-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}><span className="shrink-0 whitespace-nowrap" style={muted}>{label}</span><strong className="text-right text-white font-semibold min-w-0 break-words">{children}</strong></div>;
}
const Ext = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 no-underline" style={{ color: "#C9D2F0" }}>{children}<ExternalLink size={12} aria-hidden /></a>
);

export function AppPage({ initial, apps, history: firstHistory, canManage, base, tab, roadmap, whiteboardReady, work = [], workOpen = null, reports = [], releases = [], reportOpenId = null, origin = "", launch, numbers = null, rules = null, health = null, appLinks, affecting = [] }: { initial: DevAppView; apps: DevAppView[]; history: HistoryLine[]; canManage: boolean; base: string; tab: string; roadmap: RoadmapItemView[]; whiteboardReady: number; work?: WorkItemView[]; workOpen?: number | null; reports?: ReportView[]; releases?: ReleaseView[]; reportOpenId?: number | null; origin?: string;
  launch?: { items: LaunchItemView[]; costs: { lines: CostLineView[]; monthly: number; missing: number }; domains: DomainView[]; revenue: AppRevenueView }; numbers?: NumbersView | null; rules?: RulesView | null; health?: HealthTabView | null; appLinks?: AppLinkView[]; affecting?: (WorkItemView & { appKey: string; appName: string })[] }) {
  const [app, setApp] = useState(initial);
  const [history, setHistory] = useState(firstHistory);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = APP_TABS.find(t => t.key === tab) ?? APP_TABS[0];
  const byKey = new Map(apps.map(a => [a.key, a]));
  const next = nextStage(app.stage);
  const nowList = roadmap.filter(i => i.column === "now").sort((a, b) => a.sortOrder - b.sortOrder);
  const openWork = work.filter(w => w.status === "building" || w.status === "testing");
  const openReports = reports.filter(r => reportOpen(r.status));

  async function refreshHistory() {
    const res = await fetch(`/api/apps/dev/${app.key}`, { cache: "no-store" });
    const json = await res.json().catch(() => null);
    if (Array.isArray(json?.history)) setHistory(json.history);
  }
  async function change(body: Record<string, unknown>) {
    setBusy(true); setError(null);
    try {
      setApp(await saveApp(app.key, body));
      await refreshHistory();
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't save"); return false; }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AppIcon app={app} size={44} />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-white m-0">{app.name}</h1>
            <p className="text-sm m-0" style={muted}><Link href={`${base}/apps/group/${app.group}`} className="no-underline" style={muted}>{groupLabel(app.group)}</Link>{app.tagline ? ` · ${app.tagline}` : ""}</p>
          </div>
        </div>
        <div className="flex items-center gap-2"><StageChip stage={app.stage} />
          {canManage && <AskClaude scope="app" appKey={app.key} title={`Ask Claude about ${app.name}`} roadmap={roadmap.map(r => ({ id: r.id, title: r.title, column: r.column }))} onAdded={() => window.location.reload()}
            presets={[
              { label: "Split a roadmap item into work items", question: "Split the roadmap item {item} into work items: one per build stage, in order, each with an estimate and a short build brief.", pickRoadmap: true },
              { label: "Suggest roadmap items from bugs and feedback", question: "Look at the open bugs and feedback and suggest roadmap items for anything that needs more than a quick fix." },
              { label: "What should we build next?", question: "What should we build next for this app, and why? Suggest roadmap items for the Now and Next columns." },
            ]} />}
          {canManage && <button type="button" onClick={() => void change({ pinned: !app.pinned })} disabled={busy} className={btnGhost} style={btnGhostStyle} aria-pressed={app.pinned}>
            {app.pinned ? <><PinOff size={14} aria-hidden /> Unpin</> : <><Pin size={14} aria-hidden /> Pin to menu</>}
          </button>}
        </div>
      </header>
      <nav aria-label="App" className="flex gap-1 border-b overflow-x-auto" style={{ borderColor: "var(--psg-card-border)" }}>
        {APP_TABS.map(t => {
          const on = t.key === current.key;
          return <Link key={t.key} href={t.key === "overview" ? `${base}/apps/app/${app.key}` : `${base}/apps/app/${app.key}?tab=${t.key}`} aria-current={on ? "page" : undefined}
            className="px-3.5 py-2.5 text-sm no-underline whitespace-nowrap" style={{ color: on ? "#fff" : "#AEB7E0", fontWeight: on ? 800 : 500, borderBottom: `3px solid ${on ? "#C9D2F0" : "transparent"}` }}>{t.label}</Link>;
        })}
      </nav>
      {error && <p role="alert" className="text-sm m-0" style={bad}>{error}</p>}

      {current.key === "roadmap" ? (
        <RoadmapTab app={app} initial={roadmap} whiteboardReady={whiteboardReady} canManage={canManage} />
      ) : current.key === "launch" && launch ? (
        <LaunchTab app={app} initialItems={launch.items} initialCosts={launch.costs} initialDomains={launch.domains} revenue={launch.revenue} canManage={canManage} />
      ) : current.key === "numbers" && numbers && launch ? (
        <NumbersTab app={app} initial={numbers} costsMonthly={launch.costs.monthly} costsMissing={launch.costs.missing} revenue={launch.revenue} canManage={canManage} base={base} />
      ) : current.key === "health" && health ? (
        <HealthTab app={app} initial={health} canManage={canManage} base={base} origin={origin} />
      ) : current.key === "rules" && rules ? (
        <RulesTab app={app} initial={rules} canManage={canManage} />
      ) : current.key === "releases" ? (
        <ReleasesTab app={app} initialReports={reports} initialReleases={releases} canManage={canManage} openId={reportOpenId} origin={origin} />
      ) : current.key === "work" ? (
        <WorkTab app={app} initial={work} roadmap={roadmap} canManage={canManage} openId={workOpen} apps={apps} links={appLinks ?? []} affecting={affecting} base={base} />
      ) : current.key !== "overview" ? (
        <Panel title={current.label}><p className="text-sm m-0" style={muted}>Coming in stage {"stage" in current ? current.stage : ""} of the Apps build plan.</p></Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-start">
          <div className="space-y-4">
            <section className="rounded-xl border p-4" style={card} aria-label="About">
              <div className="flex gap-5 items-start flex-col sm:flex-row">
                <AppIcon app={app} size={112} />
                <div className="flex-1 min-w-0 w-full">
                  <Row label="What it does">{app.whatItDoes ?? "—"}</Row>
                  <Row label="Who uses it">{app.whoUses ?? "—"}</Row>
                  <Row label="Money">{app.money ?? "—"}</Row>
                  <Row label="Company">{app.company ?? "—"}</Row>
                  <Row label={app.domains.length > 1 ? "Domains" : "Domain"}>{app.domains.join(", ") || "—"}</Row>
                  <Row label="Repo">{app.repo ? <Ext href={`https://github.com/${app.repo}`}>{app.repo}</Ext> : "—"}</Row>
                  <Row label="Test">{app.testUrl ? <Ext href={app.testUrl}>{app.testUrl.replace(/^https?:\/\//, "")}</Ext> : "—"}</Row>
                  <Row label="Live">{app.liveUrl ? <Ext href={app.liveUrl}>{app.liveUrl.replace(/^https?:\/\//, "")}</Ext> : "—"}</Row>
                </div>
              </div>
              {canManage && <div className="mt-3"><button type="button" onClick={() => setEditing(true)} className={btnGhost} style={btnGhostStyle}><Pencil size={14} aria-hidden /> Edit details</button></div>}
            </section>
            <Panel title="Roadmap: Now" right={<Link href={`${base}/apps/app/${app.key}?tab=roadmap`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Full roadmap →</Link>}
              note={nowList.length ? undefined : app.whiteboardUrl && !app.roadmapMovedAt ? "Still on the app's Whiteboard: open the Roadmap tab to bring it in." : "Nothing in Now yet."}>
              <ul className="m-0 p-0 list-none">
                {nowList.map(i => <li key={i.id} className="py-2 text-sm border-t text-white" style={{ borderColor: "var(--psg-card-border)" }}>{i.title}{i.label && <span className="text-xs ml-2" style={muted}>{i.label}</span>}</li>)}
              </ul>
            </Panel>
          </div>
          <div className="space-y-4">
            <Panel title="Work on now" right={<Link href={`${base}/apps/app/${app.key}?tab=work`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Work board →</Link>}
              note={openWork.length ? undefined : "Nothing being built or tested."}>
              <ul className="m-0 p-0 list-none">
                {openWork.map(w => <li key={w.id} className="py-2 text-sm border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                  <Link href={`${base}/apps/app/${app.key}?tab=work&item=${w.id}`} className="text-white no-underline hover:underline">{w.title}</Link>
                  <span className="text-xs ml-2" style={muted}>{workLabel(w.status)}{w.plannedWeek ? ` · ${weekText(w.plannedWeek)}` : ""}</span>
                </li>)}
              </ul>
            </Panel>
            {launch && (() => {
              const p = launchProgress(launch.items), rev = revenueMonthly(launch.revenue);
              return (
                <Panel title="Money" right={<Link href={`${base}/apps/app/${app.key}?tab=launch`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>Launch and money →</Link>}>
                  <dl className="text-sm m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                    <dt style={muted}>Costs a month</dt><dd className="m-0 text-white font-bold">{pounds(launch.costs.monthly)}{launch.costs.missing ? <span className="font-normal text-xs" style={muted}> ({launch.costs.missing} without a cost yet)</span> : null}</dd>
                    <dt style={muted}>Revenue a month</dt><dd className="m-0 text-white">{rev == null ? "—" : pounds(rev)}{launch.revenue.source === "sage" ? <span className="text-xs" style={muted}> from Sage</span> : null}</dd>
                    {(app.stage === "launching" || p.done > 0) && <><dt style={muted}>Launch checklist</dt><dd className="m-0 text-white">{p.done} of {p.total} done</dd></>}
                  </dl>
                </Panel>
              );
            })()}
            <Panel title="Bugs and feedback" right={<Link href={`${base}/apps/app/${app.key}?tab=releases`} className="text-sm font-bold no-underline" style={{ color: "#C9D2F0" }}>All →</Link>}
              note={openReports.length ? undefined : `Nothing open.${releases[0] ? ` Last release ${releases[0].version}.` : ""}`}>
              {openReports.length > 0 && <p className="text-sm m-0 text-white">{openReports.filter(r => r.kind === "bug").length} bugs, {openReports.filter(r => r.kind === "feedback").length} feedback, {openReports.filter(r => r.kind === "support").length} support{openReports.some(r => r.urgent) ? <strong style={{ color: "#FFB4A8" }}> · {openReports.filter(r => r.urgent).length} urgent</strong> : null}{releases[0] ? <span style={muted}> · last release {releases[0].version}</span> : null}</p>}
            </Panel>
            <Panel title="Next steps">
              <Row label="Stage">{stageLabel(app.stage)}</Row>
              <Row label="Next milestone">{app.nextMilestone ?? "None set"}</Row>
              <Row label="Target">{app.target ?? "None set"}</Row>
              {canManage && next && (
                <div className="mt-3"><button type="button" disabled={busy} onClick={() => void change({ stage: next })} className={btnSolid} style={btnSolidStyle}>Move to {stageLabel(next)} <ArrowRight size={14} aria-hidden /></button></div>
              )}
            </Panel>
            {appLinks ? <LinksPanel app={app} apps={apps} initial={appLinks} canManage={canManage} base={base} /> : (
            <Panel title="Links" note={linksFor(app.key).length ? undefined : "No links to other apps yet."}>
              <ul className="m-0 p-0 list-none">
                {linksFor(app.key).map((l, i) => {
                  const other = byKey.get(l.other);
                  return <li key={i} className="py-2 text-sm border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    {other ? <Link href={`${base}/apps/app/${other.key}`} className="font-bold text-white no-underline hover:underline">{other.name}</Link> : <strong>{l.other}</strong>}{" "}
                    <span style={muted}>{l.dir === "out" ? "→" : "←"} {l.note}</span>
                  </li>;
                })}
              </ul>
            </Panel>)}
            <Panel title="History">
              {history.length === 0 ? <p className="text-sm m-0" style={muted}>No changes yet.</p> : (
                <ul className="m-0 p-0 list-none">
                  {history.map(h => <li key={h.id} className="py-2 text-xs border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <span className="text-white">{h.detail}</span><br /><span style={muted}>{h.who}{h.source !== "hub" ? ` (via ${h.source === "claude" ? "Claude" : "Claude in chat"})` : ""} · {fmtTime(h.at)}</span>
                  </li>)}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
      {editing && <EditApp app={app} busy={busy} onClose={() => setEditing(false)} onSave={async body => { if (await change(body)) setEditing(false); }} />}
    </div>
  );
}

const EDIT_FIELDS: { key: keyof DevAppView; label: string; long?: boolean; hint?: string }[] = [
  { key: "name", label: "Name" }, { key: "tagline", label: "Short line" },
  { key: "whatItDoes", label: "What it does", long: true }, { key: "whoUses", label: "Who uses it" }, { key: "money", label: "Money", long: true },
  { key: "company", label: "Company" }, { key: "domains", label: "Domains", hint: "Separate with commas" },
  { key: "repo", label: "Repo", hint: "GitHub owner/name" }, { key: "testUrl", label: "Test link", hint: "https://…" }, { key: "liveUrl", label: "Live link", hint: "https://…" },
  { key: "supportEmail", label: "Support email", hint: "emails to it are filed under this app" },
  { key: "nextMilestone", label: "Next milestone" }, { key: "target", label: "Target", hint: "e.g. Jan 2027" }, { key: "initials", label: "Initials (when there's no icon)" },
];

function EditApp({ app, busy, onClose, onSave }: { app: DevAppView; busy: boolean; onClose: () => void; onSave: (body: Record<string, unknown>) => void }) {
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(EDIT_FIELDS.map(f => [f.key, f.key === "domains" ? app.domains.join(", ") : String(app[f.key] ?? "")])));
  const [group, setGroup] = useState<DevGroup>(app.group);
  return (
    <SidePanel title={`Edit ${app.name}`} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); onSave({ ...form, group }); }} className="space-y-3">
        {EDIT_FIELDS.map(f => (
          <label key={f.key} className="block text-sm">
            <span className="text-white font-semibold">{f.label}</span>{f.hint && <span className="text-xs ml-2" style={muted}>{f.hint}</span>}
            {f.long
              ? <textarea rows={3} value={form[f.key]} onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))} className={`${inputCls} mt-1`} style={inputStyle} />
              : <input value={form[f.key]} onChange={e => setForm(s => ({ ...s, [f.key]: e.target.value }))} className={`${inputCls} mt-1`} style={inputStyle} />}
          </label>
        ))}
        <label className="block text-sm"><span className="text-white font-semibold">Group</span>
          <select value={group} onChange={e => setGroup(e.target.value as DevGroup)} className={`${inputCls} mt-1`} style={inputStyle}>
            {DEV_GROUPS.map(g => <option key={g.key} value={g.key}>{g.label}</option>)}
          </select>
        </label>
        <div className="flex gap-2 pt-2">
          <button type="submit" disabled={busy} className={btnSolid} style={btnSolidStyle}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" onClick={onClose} className={btnGhost} style={btnGhostStyle}>Cancel</button>
        </div>
      </form>
    </SidePanel>
  );
}
