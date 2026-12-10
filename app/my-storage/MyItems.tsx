"use client";

// Storage, stage 4 (9 Dec 2026): a client's items in storage, with photos, and asking for some out
// on a day. Stage 6 (10 Dec 2026): the inventory as a PDF, with photos and where each item is.
import { useState } from "react";
import { CONDITIONS } from "@/lib/storageItemsCore";
import { downloadInventoryPDF } from "@/lib/storageInventoryPdf";

export type ClientStorage = {
  id: number; number: string; status: string;
  items: { id: number; code: string; name: string; kind: string; quantity: number; condition: string; conditionNote: string | null; status: string; position: string | null; clientRef: string | null; space: { code: string } | null; photos: { id: number }[] }[];
  requests: { id: number; wantedOn: string; status: string; declineReason: string | null; note: string | null; items: { item: { code: string; name: string } }[] }[];
};

const box: React.CSSProperties = { border: "1px solid var(--tws-line)", background: "var(--tws-card)", borderRadius: 8, padding: 16, display: "flex", flexDirection: "column", gap: 10 };
const field: React.CSSProperties = { padding: "8px 10px", border: "1px solid var(--tws-line)", borderRadius: 6, fontSize: 14, background: "transparent", color: "inherit", minWidth: 0 };
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const REQ: Record<string, string> = { open: "Asked for", done: "Loaded out", declined: "Can't be done" };

export default function MyItems({ initial, company }: { initial: ClientStorage[]; company: string | null }) {
  const [list, setList] = useState(initial);
  const [picked, setPicked] = useState<Record<number, Set<number>>>({});
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ id: number; text: string; bad?: boolean } | null>(null);
  const [making, setMaking] = useState<number | null>(null);
  if (!list.length) return null;

  async function inventory(b: ClientStorage) {
    setMaking(b.id);
    try {
      await downloadInventoryPDF({ number: b.number, client: company, production: null, items: b.items.filter(i => i.status !== "out") }, id => `/api/my-storage/photos/${id}`);
    } catch { setMsg({ id: b.id, text: "The inventory couldn't be made. Try again.", bad: true }); }
    finally { setMaking(null); }
  }

  async function ask(b: ClientStorage) {
    const ids = [...(picked[b.id] ?? [])];
    const res = await fetch(`/api/my-storage/${b.id}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemIds: ids, wantedOn: when, note }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res?.ok) { setMsg({ id: b.id, text: j.error ?? "That didn't go through. Try again.", bad: true }); return; }
    setList(j.storage); setPicked({}); setNote("");
    setMsg({ id: b.id, text: "Sent. We'll confirm when they're loaded out." });
  }

  return (
    <>
      {list.map(b => {
        const mine = picked[b.id] ?? new Set<number>();
        const canAsk = ["live", "ending"].includes(b.status);
        return (
          <section key={b.id} style={box} aria-label={`Your items on ${b.number}`}>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Your items · {b.number}</h2>
              <button type="button" disabled={making === b.id} onClick={() => void inventory(b)} style={{ border: "1px solid var(--tws-accent-ink)", color: "var(--tws-accent-ink)", background: "none", padding: "7px 12px", fontWeight: 700, fontFamily: "inherit", cursor: "pointer", opacity: making === b.id ? 0.5 : 1 }}>{making === b.id ? "Making the PDF…" : "↓ Inventory PDF"}</button>
            </div>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
              {b.items.map(i => (
                <li key={i.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 0", borderTop: "1px solid var(--tws-line)", opacity: i.status === "out" ? 0.6 : 1 }}>
                  {canAsk && <input type="checkbox" disabled={i.status !== "in"} checked={mine.has(i.id)} aria-label={`Ask for ${i.name}`} style={{ width: 18, height: 18 }}
                    onChange={() => setPicked(p => { const n = new Set(p[b.id] ?? []); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return { ...p, [b.id]: n }; })} />}
                  {i.photos[0]
                    // eslint-disable-next-line @next/next/no-img-element -- the client's own item photo, served by our route
                    ? <a href={`/api/my-storage/photos/${i.photos[0].id}`} target="_blank" rel="noreferrer"><img src={`/api/my-storage/photos/${i.photos[0].id}`} alt={i.name} width={64} height={48} style={{ width: 64, height: 48, objectFit: "cover", borderRadius: 4 }} /></a>
                    : <span style={{ width: 64, height: 48, borderRadius: 4, border: "1px dashed var(--tws-line)", flex: "0 0 auto" }} aria-hidden="true" />}
                  <span style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                    <strong>{i.name}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</strong>
                    <span style={{ fontSize: 12, color: "var(--tws-muted)" }}><span style={{ fontFamily: "monospace" }}>{i.code}</span>{i.clientRef ? ` · your ref ${i.clientRef}` : ""} · {CONDITIONS[i.condition as keyof typeof CONDITIONS] ?? i.condition}{i.conditionNote ? `: ${i.conditionNote}` : ""}</span>
                  </span>
                  <span style={{ fontSize: 13, color: "var(--tws-muted)", whiteSpace: "nowrap" }}>{i.status === "out" ? "Out with you" : i.space?.code ?? ""}</span>
                </li>
              ))}
            </ul>
            {canAsk && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end", borderTop: "1px solid var(--tws-line)", paddingTop: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600 }}>Wanted on<input type="date" value={when} onChange={e => setWhen(e.target.value)} style={field} /></label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 600, flex: 1, minWidth: 180 }}>Note (optional)<input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. collecting at 9am" style={field} /></label>
                <button type="button" disabled={!mine.size || !when} onClick={() => void ask(b)} style={{ padding: "9px 14px", borderRadius: 6, fontWeight: 800, background: "var(--tws-accent-ink)", color: "var(--tws-accent-on)", opacity: !mine.size || !when ? 0.5 : 1 }}>Ask for {mine.size || ""} item{mine.size === 1 ? "" : "s"} out</button>
              </div>
            )}
            {msg?.id === b.id && <p role={msg.bad ? "alert" : "status"} style={{ margin: 0, fontSize: 14, color: msg.bad ? "var(--tws-bad-ink, #c00)" : "var(--tws-good-ink, inherit)" }}>{msg.text}</p>}
            {b.requests.length > 0 && (
              <ul style={{ listStyle: "none", margin: 0, padding: 0, fontSize: 13, color: "var(--tws-muted)" }}>
                {b.requests.map(r => <li key={r.id}>{REQ[r.status] ?? r.status} for {day(r.wantedOn)}: {r.items.map(x => x.item.name).join(", ")}{r.declineReason ? ` · ${r.declineReason}` : ""}</li>)}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}
