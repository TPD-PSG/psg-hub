"use client";

// Events stage 4.2 (mock-up "Client view"): for you to look at, key dates, your event fund (approve invoices over
// the limit, the statement and receipts) and messages with your PSG events team.
import { useState } from "react";
import { useRouter } from "next/navigation";

type Show = { line: string; label: string; tone: "good" | "warn" | "bad" | "plain"; action: "signoff" | "comment" | "view" | null };
type Item = { id: number; title: string; kind: string; kindLabel: string; note: string | null; fileName: string | null; status: string; comment: string | null; show: Show };
type FileRef = { id: number; kind: string; name: string };
type Event = {
  id: number; name: string; client: string | null; where: string | null; dates: string; lead: string | null;
  items: Item[]; keyDates: { label: string; date: string; when: string }[];
  fund: null | { paidIn: number; spent: number; balance: number; limit: number; waiting: { id: number; payee: string; what: string | null; reference: string | null; amount: number; label: string; files: FileRef[] }[]; statement: { at: string; what: string; in: number; out: number; balance: number; files: FileRef[] }[]; calls: { id: number; label: string; amount: number; status: string; dueKind: string; dueDate: string | null }[] };
  messages: { id: number; fromClient: boolean; name: string; body: string; at: string }[];
};
export type MyEventsData = { me: { name: string; company: string | null }; events: { id: number; name: string; dates: string }[]; event: Event | null };

const gbp = (n: number) => `£${n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dm = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
const dmt = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const card = { background: "var(--tws-card)", border: "1px solid var(--tws-line)", padding: 20 } as const;
const muted = { color: "var(--tws-muted)" } as const;
const caps = { fontSize: 11, letterSpacing: "0.2em", textTransform: "uppercase" as const, fontWeight: 700, color: "var(--tws-muted)" };
const btn = { background: "var(--tws-accent)", color: "var(--tws-ink)", border: 0, padding: "8px 14px", fontWeight: 700, fontSize: 13, cursor: "pointer" } as const;
const ghost = { background: "transparent", color: "var(--tws-ink)", border: "1px solid var(--tws-line)", padding: "7px 12px", fontWeight: 600, fontSize: 13, cursor: "pointer" } as const;
const field = { width: "100%", background: "var(--tws-ground)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)", padding: "8px 10px", fontSize: 14 } as const;
const toneColor = (t: Show["tone"]) => (t === "good" ? "var(--tws-good, #2e9e5b)" : t === "warn" ? "var(--tws-accent)" : t === "bad" ? "#d9534f" : "var(--tws-muted)");

export default function MyEvents({ initial }: { initial: MyEventsData }) {
  const router = useRouter();
  const [e, setE] = useState<Event | null>(initial.event);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [showStatement, setShowStatement] = useState(false);
  const [asking, setAsking] = useState<number | null>(null);
  if (!e) return (
    <div className="px-4 sm:px-10 py-10"><div className="max-w-xl" style={card}><h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>Your events</h1><p className="text-sm m-0" style={muted}>There&apos;s nothing here yet. Your PSG events lead will let you know when your event is ready to look at.</p></div></div>
  );
  async function send(url: string, method: string, body: unknown): Promise<boolean> {
    setMsg(null);
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "That didn't go through"); return false; }
    setE(j);
    return true;
  }
  const base = `/api/my-events/${e.id}`;
  const item = open ? e.items.find(i => i.id === open) ?? null : null;

  return (
    <div className="px-4 sm:px-10 py-8 flex flex-col gap-5" style={{ maxWidth: 1180 }}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>{e.name}</h1>
          <p className="text-sm m-0 mt-1" style={muted}>{[e.dates, e.where, e.lead ? `your PSG events lead: ${e.lead}` : null].filter(Boolean).join(" · ")}</p>
        </div>
        {initial.events.length > 1 && (
          <label className="text-xs flex flex-col gap-1" style={muted}>Your events
            <select style={{ ...field, width: "auto" }} value={e.id} onChange={ev => router.push(`/my-events?e=${ev.target.value}`)}>
              {initial.events.map(x => <option key={x.id} value={x.id}>{`${x.name} · ${x.dates}`}</option>)}
            </select>
          </label>
        )}
      </div>
      {msg && <p role="alert" className="text-sm m-0" style={{ color: "#d9534f" }}>{msg}</p>}

      <div className="grid gap-5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" }}>
        <section style={card} aria-labelledby="look">
          <h2 id="look" style={{ ...caps, margin: "0 0 12px" }}>For you to look at</h2>
          {e.items.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing to look at just now.</p> : e.items.map(i => (
            <div key={i.id} className="flex items-center justify-between gap-3 py-2" style={{ borderTop: "1px solid var(--tws-line)" }}>
              <div className="min-w-0"><div className="font-semibold text-sm">{i.title}</div><div className="text-xs" style={muted}>{i.show.line}</div></div>
              {i.show.action ? <button type="button" style={i.show.action === "signoff" ? btn : ghost} onClick={() => { setOpen(i.id); setText(""); setMsg(null); }}>{i.show.label}</button> : <span className="text-xs font-bold" style={{ color: toneColor(i.show.tone) }}>{i.show.label}</span>}
            </div>
          ))}
        </section>

        <section style={card} aria-labelledby="dates">
          <h2 id="dates" style={{ ...caps, margin: "0 0 12px" }}>Key dates</h2>
          {e.keyDates.length === 0 ? <p className="text-sm m-0" style={muted}>Dates to follow.</p> : e.keyDates.map((d, n) => (
            <div key={n} className="flex justify-between gap-3 py-2 text-sm" style={{ borderTop: "1px solid var(--tws-line)" }}><span>{d.label}</span><span className="font-semibold text-right">{d.when}</span></div>
          ))}
        </section>

        {e.fund && (
          <section style={card} aria-labelledby="fund">
            <h2 id="fund" style={{ ...caps, margin: "0 0 12px" }}>Your event fund</h2>
            {([["Paid in", e.fund.paidIn], ["Spent with suppliers", e.fund.spent], ["Balance", e.fund.balance]] as const).map(([l, v]) => (
              <div key={l} className="flex justify-between py-2 text-sm" style={{ borderTop: "1px solid var(--tws-line)" }}><span>{l}</span><span className={l === "Balance" ? "font-extrabold" : "font-semibold"}>{gbp(v)}</span></div>
            ))}
            {e.fund.waiting.length > 0 && (
              <div className="mt-3 p-3" style={{ border: "1px solid var(--tws-accent)" }}>
                <div style={caps}>Waiting for your approval</div>
                {e.fund.waiting.map(w => (
                  <div key={w.id} className="py-2 flex flex-col gap-2">
                    <div className="text-sm"><span className="font-semibold">{w.label}</span>{w.what ? <span style={muted}>{` · ${w.what}`}</span> : null}</div>
                    {w.files.map(f => <a key={f.id} href={`${base}/files/${f.id}`} target="_blank" rel="noreferrer" className="text-xs" style={{ color: "var(--tws-ink)" }}>{`View the invoice: ${f.name}`}</a>)}
                    {asking === w.id ? (
                      <form className="flex flex-col gap-2" onSubmit={async ev => { ev.preventDefault(); if (await send(`${base}/funds/${w.id}`, "PUT", { do: "query", comment: text })) { setAsking(null); setText(""); } }}>
                        <textarea aria-label="Your question" style={field} rows={2} value={text} onChange={ev => setText(ev.target.value)} placeholder="What would you like to know?" />
                        <div className="flex gap-2"><button type="submit" style={btn}>Send question</button><button type="button" style={ghost} onClick={() => setAsking(null)}>Cancel</button></div>
                      </form>
                    ) : (
                      <div className="flex gap-2"><button type="button" style={btn} onClick={() => { if (window.confirm(`Approve paying ${w.label} from your event fund?`)) void send(`${base}/funds/${w.id}`, "PUT", { do: "approve" }); }}>Approve</button><button type="button" style={ghost} onClick={() => { setAsking(w.id); setText(""); }}>Ask about it</button></div>
                    )}
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs mt-3 mb-2" style={muted}>{`PSG pays your suppliers from this fund at cost, as your agent. You approve any invoice over ${gbp(e.fund.limit)}.`}</p>
            <button type="button" style={ghost} aria-expanded={showStatement} onClick={() => setShowStatement(!showStatement)}>{showStatement ? "Hide the statement" : "View statement and receipts"}</button>
          </section>
        )}

        <section style={card} aria-labelledby="msgs">
          <h2 id="msgs" style={{ ...caps, margin: "0 0 12px" }}>Messages</h2>
          <div className="flex flex-col gap-2" style={{ maxHeight: 340, overflowY: "auto" }}>
            {e.messages.length === 0 ? <p className="text-sm m-0" style={muted}>No messages yet.</p> : e.messages.map(m => (
              <div key={m.id} className="text-sm p-2" style={{ background: m.fromClient ? "transparent" : "var(--tws-ground)", border: "1px solid var(--tws-line)", marginLeft: m.fromClient ? 24 : 0, marginRight: m.fromClient ? 0 : 24 }}>
                <div className="text-xs" style={muted}>{`${m.name} · ${dmt(m.at)}`}</div>
                <div style={{ whiteSpace: "pre-wrap" }}>{m.body}</div>
              </div>
            ))}
          </div>
          <MessageBox onSend={body => send(`${base}/messages`, "POST", { body })} />
        </section>
      </div>

      {e.fund && showStatement && (
        <section style={card} aria-labelledby="stmt">
          <h2 id="stmt" style={{ ...caps, margin: "0 0 12px" }}>Fund statement</h2>
          {e.fund.statement.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing in or out yet.</p> : (
            <div style={{ overflowX: "auto" }}><table className="w-full text-sm" style={{ borderCollapse: "collapse" }}>
              <thead><tr style={caps}><th className="text-left py-1 pr-2">Date</th><th className="text-left py-1 pr-2">What</th><th className="text-right py-1 pr-2">In</th><th className="text-right py-1 pr-2">Out</th><th className="text-right py-1">Balance</th></tr></thead>
              <tbody>{e.fund.statement.map((s, n) => (
                <tr key={n} style={{ borderTop: "1px solid var(--tws-line)" }}>
                  <td className="py-2 pr-2 whitespace-nowrap">{dm(s.at)}</td>
                  <td className="py-2 pr-2">{s.what}{s.files.map(f => <a key={f.id} href={`${base}/files/${f.id}`} target="_blank" rel="noreferrer" className="block text-xs" style={{ color: "var(--tws-ink)" }}>{`${f.kind === "receipt" ? "Receipt" : "Invoice"}: ${f.name}`}</a>)}</td>
                  <td className="py-2 pr-2 text-right">{s.in ? gbp(s.in) : "—"}</td>
                  <td className="py-2 pr-2 text-right">{s.out ? gbp(s.out) : "—"}</td>
                  <td className="py-2 text-right font-semibold">{gbp(s.balance)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {e.fund.calls.length > 0 && <p className="text-xs mt-3 mb-0" style={muted}>{"Funds calls: " + e.fund.calls.map(c => `${c.label} ${gbp(c.amount)} (${c.status === "received" ? "received" : c.dueKind === "on_booking" ? "due on booking" : c.dueDate ? `due ${dm(c.dueDate)}` : "due"})`).join(" · ")}</p>}
        </section>
      )}

      {item && (
        <div role="dialog" aria-modal="true" aria-labelledby="itemTitle" className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.55)" }} onClick={() => setOpen(null)}>
          <div style={{ ...card, maxWidth: 520, width: "100%" }} onClick={ev => ev.stopPropagation()}>
            <h2 id="itemTitle" style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800 }}>{item.title}</h2>
            <p className="text-xs m-0 mb-3" style={muted}>{item.kindLabel}</p>
            {item.note && <p className="text-sm" style={{ whiteSpace: "pre-wrap" }}>{item.note}</p>}
            {item.fileName && <p className="text-sm"><a href={`${base}/items/${item.id}`} target="_blank" rel="noreferrer" style={{ color: "var(--tws-ink)", fontWeight: 600 }}>{`Open ${item.fileName}`}</a></p>}
            {item.show.action !== "view" && <textarea aria-label="Your comments" style={field} rows={3} value={text} onChange={ev => setText(ev.target.value)} placeholder={item.kind === "signoff" ? "Comments (needed if you'd like changes)" : "Your comments"} />}
            {msg && <p role="alert" className="text-sm" style={{ color: "#d9534f" }}>{msg}</p>}
            <div className="flex flex-wrap gap-2 mt-3 justify-end">
              {item.show.action === "signoff" && <><button type="button" style={ghost} onClick={async () => { if (await send(`${base}/items/${item.id}`, "PUT", { decision: "changes", comment: text })) setOpen(null); }}>Ask for changes</button><button type="button" style={btn} onClick={async () => { if (await send(`${base}/items/${item.id}`, "PUT", { decision: "approved", comment: text })) setOpen(null); }}>Sign off</button></>}
              {item.show.action === "comment" && item.status !== "seen" && <button type="button" style={btn} onClick={async () => { if (await send(`${base}/items/${item.id}`, "PUT", { comment: text })) setOpen(null); }}>Send comments</button>}
              {item.show.action === "view" && item.status !== "seen" && <button type="button" style={btn} onClick={async () => { if (await send(`${base}/items/${item.id}`, "PUT", {})) setOpen(null); }}>Mark as seen</button>}
              <button type="button" style={ghost} onClick={() => setOpen(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MessageBox({ onSend }: { onSend: (body: string) => Promise<boolean> }) {
  const [body, setBody] = useState("");
  return (
    <form className="flex flex-col gap-2 mt-3" onSubmit={async ev => { ev.preventDefault(); if (body.trim() && (await onSend(body))) setBody(""); }}>
      <textarea aria-label="Message to your events team" style={field} rows={2} value={body} onChange={ev => setBody(ev.target.value)} placeholder="Message your events team" />
      <div><button type="submit" style={btn}>Send</button></div>
    </form>
  );
}
