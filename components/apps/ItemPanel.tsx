"use client";

// An inbox item in full (13 Dec 2026, wave 2): the request or suggestion text, or the support thread, and what can
// be done to it (only for those who can act in the apps). Everything from the app is plain text. After an action
// the page asks the apps again, so the inbox shows the new state.
import { useEffect, useState } from "react";
import type { ItemDetail } from "@/lib/appsActionsCore";
import type { MergedInboxItem } from "@/lib/appsFeedCore";
import { KIND_LABEL } from "@/lib/appsFeedCore";
import ActionButtons from "./ActionButtons";
import { Dot, OpenLink, SidePanel, bad, muted } from "./AppsUi";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function ItemPanel({ item, onClose, onChanged }: { item: MergedInboxItem; onClose: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<ItemDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    fetch(`/api/apps/${encodeURIComponent(item.app)}/items/${encodeURIComponent(item.id)}`, { cache: "no-store" })
      .then(async res => {
        const json = await res.json().catch(() => null);
        if (!live) return;
        if (res.ok && json?.item) { setDetail(json.item as ItemDetail); setError(null); }
        else setError(typeof json?.error === "string" ? json.error : `Couldn't load it (${res.status})`);
      })
      .catch(() => live && setError("Couldn't load it"));
    return () => { live = false; };
  }, [item.app, item.id, reload]);

  const d = detail;
  return (
    <SidePanel title={item.title} onClose={onClose}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={muted}>
        <span className="inline-flex items-center gap-1.5 text-white"><Dot colour={item.colour} />{item.appName}</span>
        <span>{KIND_LABEL[item.kind]}</span>
        <span>{d?.status ?? item.status}</span>
        {item.from && <span>From {item.from}</span>}
        <span>{when(item.createdAt)}</span>
        <OpenLink href={d?.url || item.url} label={`Open ${item.title} in ${item.appName}`} text={`Open in ${item.appName}`} />
      </div>
      {!d && !error && <p className="text-sm m-0" style={muted}>Loading…</p>}
      {error && <p className="text-sm m-0" style={bad} role="alert">{error}</p>}
      {d?.body && <p className="text-sm m-0 text-white whitespace-pre-wrap">{d.body}</p>}
      {d?.thread && (
        <ol className="list-none m-0 p-0 space-y-2" aria-label="Conversation">
          {d.thread.map((t, i) => (
            <li key={i} className="rounded-lg px-3 py-2" style={{ background: t.from === "staff" ? "rgba(61,68,212,0.18)" : "rgba(255,255,255,0.04)", border: "1px solid var(--psg-card-border)" }}>
              <div className="text-[11px] mb-1" style={muted}>{t.name} · {t.from === "staff" ? "PSG" : "Customer"} · {when(t.at)}</div>
              <div className="text-sm text-white whitespace-pre-wrap">{t.text}</div>
            </li>
          ))}
        </ol>
      )}
      {d && d.actions.length > 0 && (
        <ActionButtons appKey={item.app} appName={item.appName} target={item.id} actions={d.actions} onDone={() => { setReload(n => n + 1); onChanged(); }} />
      )}
    </SidePanel>
  );
}
