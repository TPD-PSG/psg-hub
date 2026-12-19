"use client";
// Marketing bot on the Overview (stage 1c, 6 Dec 2026): the coming batch, post ideas the bot has
// found in the Hub, and "Brief the bot". The bot drafts Thursday night; nothing posts until approved.
import { useCallback, useEffect, useState } from "react";
import { card, eyebrow, inp, inpStyle, muted, type MarketingTab } from "./marketingTypes";

type Batch = { id: number; weekStart: string; label: string; builtAt: string | null; building: boolean; emailedAt: string | null; approvedAt: string | null; error: string | null; counts: Record<string, number> };
type Idea = { key: string; what: string; label: string; when: string; check: string | null; brand: { id: number; name: string; color: string | null } };
type Brief = { id: number; text: string; createdAt: string; brand: { id: number; name: string; color: string | null } | null; createdBy: { id: number; name: string } | null };
type BrandOpt = { id: number; name: string; active: boolean };

const ukDate = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });

export function BatchCard({ admin, onOpen }: { admin: boolean; onOpen: (t: MarketingTab) => void }) {
  const [data, setData] = useState<{ nextWeek: string; batches: Batch[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => fetch("/api/marketing/batches").then(r => (r.ok ? r.json() : null)).then(x => { if (x) setData(x); }).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const next = data?.batches.find(b => b.weekStart === data.nextWeek) ?? null;
  const building = !!next?.building;
  // While the bot drafts, look again every 15 seconds
  useEffect(() => {
    if (!building) return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [building, load]);

  const waiting = next?.counts.in_batch ?? 0;
  const runNow = async () => {
    setMsg(null);
    const r = await fetch("/api/marketing/batches", { method: "POST", body: JSON.stringify({}) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) setMsg(x.error ?? "Couldn't start the bot");
    load();
  };

  let title = "No batch yet";
  let line = "The bot drafts next week's batch every Thursday night and emails the approver on Friday morning. Nothing is posted until a batch is approved.";
  if (building) { title = "Drafting…"; line = "The bot is drafting next week's posts. This takes a minute or two."; }
  else if (next?.approvedAt) { title = "Approved"; line = `Next week's batch (${next.label}) is approved.`; }
  else if (waiting) { title = `${waiting} post${waiting === 1 ? "" : "s"} for ${next!.label}`; line = `Drafted ${next!.builtAt ? ukDate(next!.builtAt) : ""}${next!.emailedAt ? `, approver emailed ${ukDate(next!.emailedAt)}` : ""}. Nothing is posted until it&apos;s approved.`; }
  else if (next?.builtAt) { title = "Nothing to post"; line = `The bot found nothing new for ${next.label}. Brief it below, or add posts by hand.`; }

  return (
    <div className="border p-5 space-y-3" style={{ backgroundColor: "rgba(37,99,235,0.18)", borderColor: "rgba(96,165,250,0.35)" }}>
      <div className={eyebrow} style={{ color: "#bfdbfe" }}>Next week&apos;s batch</div>
      <h3 className="text-xl font-bold text-white">{title}</h3>
      <p className="text-sm" style={{ color: "#dbeafe" }}>{line}</p>
      {next?.error && <p className="text-xs" style={{ color: "#fca5a5" }}>{next.error}</p>}
      {msg && <p className="text-xs" style={{ color: "#fca5a5" }}>{msg}</p>}
      <div className="flex flex-wrap gap-2">
        {waiting > 0 && (
          <button onClick={() => onOpen("approvals")} className="text-sm px-4 py-2 font-medium bg-white" style={{ color: "#0b1437" }}>Review &amp; approve</button>
        )}
        {admin && !building && !next?.approvedAt && (
          <button onClick={runNow} className="text-sm px-4 py-2 border text-white hover:bg-white/10" style={{ borderColor: "rgba(191,219,254,0.5)" }}>
            {next?.builtAt ? "Look again now" : "Draft next week now"}
          </button>
        )}
      </div>
    </div>
  );
}

export function IdeasAndBriefs() {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [brands, setBrands] = useState<BrandOpt[]>([]);
  const [text, setText] = useState("");
  const [brandId, setBrandId] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState<"now" | "later" | null>(null);
  const [done, setDone] = useState<{ text: string; batchId?: number } | null>(null);

  const load = useCallback(() => {
    fetch("/api/marketing/ideas").then(r => (r.ok ? r.json() : [])).then(setIdeas).catch(() => setIdeas([]));
    fetch("/api/marketing/briefs").then(r => (r.ok ? r.json() : [])).then(setBriefs).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    fetch("/api/marketing/brands").then(r => (r.ok ? r.json() : null)).then((x: { brands?: BrandOpt[] } | null) => { const live = (x?.brands ?? []).filter(b => b.active); setBrands(live); if (live[0]) setBrandId(String(live[0].id)); }).catch(() => {});
  }, []);

  // Draft it now (19 Dec 2026): the bot writes the brief's posts straight away into next week's batch
  const add = async (now: boolean) => {
    setErr(null); setDone(null); setSaving(now ? "now" : "later");
    const r = await fetch("/api/marketing/briefs", { method: "POST", body: JSON.stringify({ text, brandId: brandId || null, draftNow: now }) });
    setSaving(null);
    const x = await r.json().catch(() => ({})) as { error?: string; drafted?: { posts: number; batchId: number } | null };
    if (!r.ok) { setErr(x.error ?? "Couldn't save the brief"); return; }
    setText("");
    if (!now) setDone({ text: "Saved. The bot will draft it on Thursday." });
    else if (x.drafted) setDone({ text: `Drafted ${x.drafted.posts} post${x.drafted.posts === 1 ? "" : "s"} into next week's batch.`, batchId: x.drafted.batchId });
    else setErr(x.error ?? "The bot couldn't draft it now. It's saved for Thursday.");
    load();
  };
  const remove = async (id: number) => {
    const r = await fetch(`/api/marketing/briefs/${id}`, { method: "DELETE" });
    if (!r.ok) setErr((await r.json().catch(() => ({}))).error ?? "Couldn't remove it");
    load();
  };

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="border p-5" style={card}>
        <h3 className="font-semibold text-white mb-1">Post ideas found in the Hub</h3>
        <p className="text-xs mb-3" style={muted}>From the last two weeks: finished TWS builds, shows that closed, new hire stock, tenders won and new people. The bot drafts from these on Thursday.</p>
        {ideas === null ? <p className="text-sm" style={muted}>Looking…</p> : ideas.length === 0 ? <p className="text-sm" style={muted}>Nothing new found yet.</p> : (
          <ul className="space-y-2">
            {ideas.slice(0, 12).map(i => (
              <li key={i.key} className="text-sm pl-3" style={{ borderLeft: `3px solid ${i.brand.color ?? "#60a5fa"}` }}>
                <div className="text-white"><span style={muted}>{i.what}:</span> {i.label}</div>
                <div className="text-xs" style={muted}>{i.brand.name} · {ukDate(i.when)}{i.check ? ` · ${i.check}` : ""}</div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border p-5 space-y-3" style={card}>
        <h3 className="font-semibold text-white">Brief the bot</h3>
        <p className="text-xs" style={muted}>Tell it what you&apos;d like posted, and it drafts it straight away into next week&apos;s batch for you to approve. It does what you write and uses only what you write and what&apos;s in the Hub; it never makes up facts.</p>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={3} className={inp} style={inpStyle} placeholder="e.g. Post about the new paint shop at the Stoke workshop, with photos from the library" aria-label="Brief" />
        <div className="flex flex-wrap gap-2 items-center">
          <select value={brandId} onChange={e => setBrandId(e.target.value)} className="rounded px-3 py-2 text-sm text-white border" style={inpStyle} aria-label="Brand">
            {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button onClick={() => add(true)} disabled={!!saving || !text.trim()} className="text-sm px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50">{saving === "now" ? "Drafting…" : "Draft it now"}</button>
          <button onClick={() => add(false)} disabled={!!saving || !text.trim()} className="text-sm px-3 py-2 border disabled:opacity-50" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>{saving === "later" ? "Saving…" : "Save for Thursday"}</button>
        </div>
        {err && <p className="text-xs" style={{ color: "#fca5a5" }}>{err}</p>}
        {done && <p className="text-xs" style={{ color: "#86efac" }}>{done.text}{done.batchId ? <> <a href={`/marketing?tab=approvals&batch=${done.batchId}`} className="underline">Open it in Approvals</a></> : null}</p>}
        {briefs.length > 0 && (
          <ul className="space-y-2 pt-1">
            {briefs.map(b => (
              <li key={b.id} className="text-sm flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-white break-words">{b.text}</div>
                  <div className="text-xs" style={muted}>{b.brand?.name ?? "Any brand"} · {b.createdBy?.name ?? ""} · {ukDate(b.createdAt)} · waiting for Thursday</div>
                </div>
                <button onClick={() => remove(b.id)} className="text-xs text-red-400 hover:text-red-300 shrink-0">Remove</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
