"use client";

// Voice quote (roadmap idea from TWS, 2 Dec 2026): talk through the drawings piece by piece
// (materials, labour, build method) and get a rough first quote to build from. The browser's own
// speech-to-text writes what you say (or type or paste instead); Claude turns it into items and
// lines; costs come from the company's stock and labour rates. Nothing is added until you say so.
import { Fragment, useEffect, useRef, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { TRANSCRIPT_MIN, TRANSCRIPT_MAX, type QuoteLineOut } from "@/lib/voiceQuote";

type Result = { lines: QuoteLineOut[]; notes: string[]; assumptions: string[] };
type Rec = { start(): void; stop(): void; abort(): void; continuous: boolean; interimResults: boolean; lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null };

const gbp = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n);
const inp = "w-full rounded px-2 py-1.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

export default function VoiceDraft({ quoteId, markup, onAdd }: { quoteId: number; markup: string; onAdd: (lines: QuoteLineOut[]) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [interim, setInterim] = useState("");
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const rec = useRef<Rec | null>(null);
  const want = useRef(false); // keep listening through the browser's pauses until Stop

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    setCanListen(!!(w.SpeechRecognition ?? w.webkitSpeechRecognition));
    return () => { want.current = false; rec.current?.abort(); };
  }, []);

  function start() {
    const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    const r = new Ctor();
    r.continuous = true; r.interimResults = true; r.lang = "en-GB";
    r.onresult = e => {
      let done = "", now = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) done += res[0].transcript; else now += res[0].transcript;
      }
      if (done) setText(t => `${t}${t && !/\s$/.test(t) ? " " : ""}${done.trim()}`.slice(0, TRANSCRIPT_MAX));
      setInterim(now);
    };
    r.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { want.current = false; void alertDialog("The browser isn't allowed to use the microphone. Allow it in the address bar, or type the walkthrough instead."); }
    };
    r.onend = () => { setInterim(""); if (want.current) { try { r.start(); } catch { want.current = false; setListening(false); } } else setListening(false); };
    rec.current = r; want.current = true;
    try { r.start(); setListening(true); } catch { want.current = false; }
  }
  function stop() { want.current = false; rec.current?.stop(); }

  async function draft() {
    if (listening) stop();
    setBusy(true); setResult(null);
    const r = await fetch(`/api/quotes/${quoteId}/voice-draft`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcript: text, markup: Number(markup) || 0 }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r?.ok) { await alertDialog(d.error ?? "Couldn't draft the quote just now. Try again in a minute."); return; }
    setResult(d);
  }

  const sections = result ? [...new Set(result.lines.map(l => l.section))] : [];
  const total = result ? result.lines.reduce((a, l) => ({ cost: a.cost + l.quantity * l.unitCost, price: a.price + l.quantity * l.unitPrice }), { cost: 0, price: 0 }) : null;
  const tooShort = text.trim().length < TRANSCRIPT_MIN;

  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="text-xs px-3 py-1 rounded border font-medium" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-text, #fff)" }}>
      Draft from a voice walkthrough
    </button>
  );

  return (
    <section aria-label="Draft from a voice walkthrough" className="w-full rounded border p-3 flex flex-col gap-3" style={{ borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-dark-bg)" }}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="flex-1 min-w-[14rem]">
          <h3 className="m-0 text-sm font-semibold text-white">Draft from a voice walkthrough</h3>
          <p className="m-0 text-xs" style={{ color: "var(--psg-muted)" }}>
            Talk through the drawings piece by piece: materials, labour and build method. Claude turns it into items and lines priced from the stock list and labour rates, for you to check before anything is added.
          </p>
        </div>
        <button type="button" onClick={() => { stop(); setOpen(false); }} className="text-xs" style={{ color: "var(--psg-muted)" }}>Close</button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {canListen ? (
          listening
            ? <button type="button" onClick={stop} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ backgroundColor: "#b91c1c" }}><span aria-hidden="true">■ </span>Stop recording</button>
            : <button type="button" onClick={start} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ backgroundColor: "var(--psg-blue)" }}><span aria-hidden="true">● </span>{text ? "Carry on recording" : "Start recording"}</button>
        ) : (
          <span className="text-xs" style={{ color: "var(--psg-muted)" }}>This browser can&apos;t turn speech into text: type or paste the walkthrough below (Chrome, Edge and Safari can).</span>
        )}
        {listening && <span role="status" className="text-xs text-red-300">Listening… speak normally; pauses are fine.</span>}
      </div>

      <label className="block">
        <span className="block text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Walkthrough (edit anything it misheard)</span>
        <textarea rows={6} className={inp} style={inpStyle} value={text} maxLength={TRANSCRIPT_MAX} onChange={e => setText(e.target.value)}
          placeholder="e.g. Truck one: four panelled flats, eight by four, 18 mil ply skins on 3 by 1 frames, CNC the ply. Two days carpentry, a day scenic for the brick texture…" />
        {interim && <span className="block text-xs italic mt-1" style={{ color: "var(--psg-muted)" }}>{interim}</span>}
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || tooShort} onClick={draft} className="px-3 py-1.5 rounded text-xs font-semibold text-white disabled:opacity-40" style={{ backgroundColor: "var(--psg-blue)" }}>
          {busy ? "Drafting… (up to a minute)" : result ? "Draft again" : "Draft the quote lines"}
        </button>
        <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Prices use your markup of {Number(markup) || 0}%. Each draft is a small Claude charge.</span>
      </div>

      {result && (
        <div className="flex flex-col gap-2">
          {result.lines.length === 0 ? <p className="m-0 text-sm" style={{ color: "var(--psg-muted)" }}>No lines came out of that. Add more detail and draft again.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs" style={{ minWidth: 640 }}>
                <thead><tr style={{ color: "var(--psg-muted)" }}><th className="text-left py-1 pr-2">Line</th><th className="text-left pr-2">Kind</th><th className="text-right pr-2">Qty</th><th className="text-left pr-2">Unit</th><th className="text-right pr-2">Cost</th><th className="text-right">Price</th></tr></thead>
                <tbody>
                  {sections.map(s => (
                    <Fragment key={s}>
                      <tr><td colSpan={6} className="pt-2 pb-1 font-semibold text-white">{s}</td></tr>
                      {result.lines.filter(l => l.section === s).map((l, i) => (
                        <tr key={`${s}-${i}`} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                          <td className="py-1 pr-2 text-white">{l.description}{l.estimated && <span className="ml-1.5 px-1 rounded text-[10px] font-semibold" style={{ backgroundColor: "#78350f", color: "#fde68a" }}>estimate</span>}</td>
                          <td className="pr-2" style={{ color: "var(--psg-muted)" }}>{l.kind}</td>
                          <td className="text-right pr-2 text-white">{l.quantity}</td>
                          <td className="pr-2" style={{ color: "var(--psg-muted)" }}>{l.unit}</td>
                          <td className="text-right pr-2 text-white">{l.unitCost ? gbp(l.unitCost) : <span className="text-amber-300">no cost</span>}</td>
                          <td className="text-right text-white">{gbp(l.unitPrice * l.quantity)}</td>
                        </tr>
                      ))}
                    </Fragment>
                  ))}
                </tbody>
                {total && <tfoot><tr className="border-t font-semibold text-white" style={{ borderColor: "var(--psg-card-border)" }}><td colSpan={4} className="py-1">Total ex VAT</td><td className="text-right pr-2">{gbp(total.cost)}</td><td className="text-right">{gbp(total.price)}</td></tr></tfoot>}
              </table>
            </div>
          )}
          {[...result.notes, ...result.assumptions].length > 0 && (
            <ul className="m-0 pl-4 text-xs flex flex-col gap-0.5" style={{ color: "#fde68a" }}>
              {[...result.notes, ...result.assumptions].map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}
          {result.lines.length > 0 && (
            <div className="flex gap-2">
              <button type="button" onClick={() => { onAdd(result.lines); setResult(null); setText(""); setOpen(false); }} className="px-3 py-1.5 rounded text-xs font-semibold text-white" style={{ backgroundColor: "#15803d" }}>Add these lines to the quote</button>
              <button type="button" onClick={() => setResult(null)} className="px-3 py-1.5 rounded text-xs border" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>Discard</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
