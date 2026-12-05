"use client";

// Who's emailed when a build is confirmed (its Confirmation stage complete). Admins change the list.
import { useEffect, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { card, muted, input } from "@/lib/twsUi";

type Person = { id: number; name: string; email: string };
type Data = { people: Person[]; canChange: boolean; options: Person[] };

export default function ConfirmAlerts({ slug }: { slug: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const api = `/api/spaces/${slug}/confirm-alerts`;
  useEffect(() => { fetch(api).then(r => (r.ok ? r.json() : null)).then(setData).catch(() => {}); }, [api]);
  if (!data) return null;

  async function save(ids: number[]) {
    setBusy(true);
    let r: Response;
    // A dropped connection clears busy and says so, rather than leaving the picker stuck.
    try { r = await fetch(api, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIds: ids }) }); }
    catch { return alertDialog("Couldn't reach the Hub. Check your connection and try again."); }
    finally { setBusy(false); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return alertDialog(d.error ?? "That didn't work");
    setData(d);
  }
  const ids = data.people.map(p => p.id);
  const left = data.options.filter(o => !ids.includes(o.id));

  return (
    <section style={{ ...card, padding: 16 }} className="flex flex-col gap-2" aria-label="Build confirmed emails">
      <span className="text-sm font-bold">Emailed when a build is confirmed</span>
      <div className="flex gap-2 flex-wrap items-center">
        {data.people.length === 0 && <span className="text-sm" style={muted}>Nobody yet.</span>}
        {data.people.map(p => (
          <span key={p.id} className="text-sm px-2 py-1 flex gap-2 items-center" style={{ background: "var(--tws-tint)" }}>
            {p.name}
            {data.canChange && <button type="button" className="text-xs underline" disabled={busy} aria-label={`Stop emailing ${p.name}`} onClick={() => save(ids.filter(x => x !== p.id))}>Remove</button>}
          </span>
        ))}
        {data.canChange && left.length > 0 && (
          <span className="flex flex-col">
            <select aria-label="Add someone to the list" style={{ ...input, width: 220, padding: "4px 8px" }} value="" disabled={busy} onChange={e => e.target.value && save([...ids, Number(e.target.value)])}>
              <option value="">+ Add someone…</option>
              {left.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </span>
        )}
      </div>
      <span className="text-xs" style={muted}>They get an email and a Hub notification when a build&apos;s Confirmation stage is marked complete, once per build.{data.canChange ? "" : " Admins change this list."}</span>
    </section>
  );
}
