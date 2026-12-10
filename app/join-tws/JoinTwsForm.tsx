"use client";

// TWS freelancer form (10 Dec 2026, /join-tws). Like the PSG join forms (same checks, confirm email and
// Sign-ups list) but in TWS's look and asking what the workshop needs: trade, tickets with expiry,
// machines used before, own tools and transport, insurance held, and when they're free. Nothing private
// here: bank details and the insurance certificate come on the private link after approval.
import { useEffect, useState, type CSSProperties } from "react";
import { TWS_AVAILABILITY, TWS_TRADES, TWS_TRAVEL, type TwsAvailability, type TwsTravel } from "@/lib/crewSignupCore";
import { brandFonts, CAPS, FONT } from "../join-crew/publicStyle";

const v = (k: string) => `var(${k})`;
const page: CSSProperties = { minHeight: "100vh", background: v("--tws-night"), color: v("--tws-ink"), fontFamily: FONT, paddingBlock: "24px 40px", paddingLeft: "max(16px, env(safe-area-inset-left, 0px))", paddingRight: "max(16px, env(safe-area-inset-right, 0px))" };
const card: CSSProperties = { background: v("--tws-card"), borderTop: `6px solid ${v("--tws-accent")}`, padding: 20, maxWidth: 560, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 };
const kicker: CSSProperties = { fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase", color: v("--tws-accent-ink"), fontFamily: CAPS, fontWeight: 700, margin: 0 };
const title: CSSProperties = { fontSize: 24, lineHeight: 1.2, margin: 0, fontWeight: 800, textWrap: "balance" };
const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 14, fontWeight: 700 };
const input: CSSProperties = { font: "inherit", fontSize: 16, fontWeight: 400, padding: "10px 12px", border: `1px solid ${v("--tws-line")}`, borderRadius: 0, background: "#fff", color: v("--tws-ink"), width: "100%", boxSizing: "border-box" };
const hint: CSSProperties = { fontSize: 13, color: v("--tws-muted"), fontWeight: 400, margin: 0 };
const box: CSSProperties = { border: `1px solid ${v("--tws-line")}`, background: v("--tws-ground"), padding: "12px 14px", margin: 0, display: "flex", flexDirection: "column", gap: 10, minWidth: 0 };
const legend: CSSProperties = { ...kicker, padding: "0 6px", background: v("--tws-ground") };
const tick: CSSProperties = { display: "flex", alignItems: "flex-start", gap: 10, fontSize: 15, fontWeight: 400, cursor: "pointer" };
const check: CSSProperties = { marginTop: 2, width: 20, height: 20, flexShrink: 0, accentColor: v("--tws-accent-ink") };
const link: CSSProperties = { color: v("--tws-accent-ink"), fontWeight: 600 };
const button: CSSProperties = { font: "inherit", fontWeight: 700, padding: "12px 18px", border: 0, borderRadius: 0, background: v("--tws-accent-ink"), color: v("--tws-accent-on"), cursor: "pointer" };
const smallButton: CSSProperties = { ...button, background: "transparent", color: v("--tws-accent-ink"), border: `1px solid ${v("--tws-accent-ink")}`, padding: "6px 12px", fontSize: 14, alignSelf: "flex-start" };
const errorBox: CSSProperties = { background: v("--tws-bad-bg"), color: v("--tws-bad-ink"), borderLeft: `4px solid ${v("--tws-bad-ink")}`, padding: "10px 12px", fontSize: 14 };
const okBox: CSSProperties = { background: v("--tws-ground"), borderLeft: `4px solid ${v("--tws-accent")}`, padding: "12px 14px", fontWeight: 600 };

type Item = { id: number; name: string };
type Extra = { name: string; expiresAt: string };

export default function JoinTwsForm({ tokens }: { tokens: Record<string, string> }) {
  const [f, setF] = useState({ name: "", email: "", phone: "", discipline: "", skills: "", company: "", basedIn: "", message: "", agree: false, website: "" });
  const [startedAt] = useState(() => Date.now());
  const [lists, setLists] = useState<{ tickets: Item[]; machines: Item[] }>({ tickets: [], machines: [] });
  useEffect(() => { fetch("/api/crew-signup?form=tws").then(r => r.json()).then(d => setLists({ tickets: Array.isArray(d.tickets) ? d.tickets : [], machines: Array.isArray(d.machines) ? d.machines : [] })).catch(() => {}); }, []);
  const [policy, setPolicy] = useState<{ number: number; publicToken: string } | null>(null);
  const [readPolicy, setReadPolicy] = useState(false);
  useEffect(() => { fetch("/api/hs-policy").then(r => (r.ok ? r.json() : null)).then(d => d?.publicToken && setPolicy({ number: d.number, publicToken: d.publicToken })).catch(() => {}); }, []);

  // The workshop answers
  const [tickets, setTickets] = useState<Record<number, string>>({}); // ticked ticket type → expiry ("" = none given)
  const [extras, setExtras] = useState<Extra[]>([]);
  const [machines, setMachines] = useState<Set<number>>(new Set());
  const [kit, setKit] = useState({ ownTools: false, ownPowerTools: false, licence: false, ownVan: false });
  const [insurance, setInsurance] = useState<"" | "yes" | "no">("");
  const [insuranceExpiry, setInsuranceExpiry] = useState("");
  const [avail, setAvail] = useState<Set<TwsAvailability>>(new Set());
  const [travel, setTravel] = useState<TwsTravel | "">("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF(x => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));
  const toggle = <T,>(s: Set<T>, x: T) => { const n = new Set(s); if (n.has(x)) n.delete(x); else n.add(x); return n; };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const tws = {
      tickets: [
        ...Object.entries(tickets).map(([id, exp]) => ({ typeId: Number(id), expiresAt: exp || null })),
        ...extras.filter(x => x.name.trim()).map(x => ({ name: x.name, expiresAt: x.expiresAt || null })),
      ],
      machineIds: [...machines], ...kit,
      insurance: insurance === "yes", insuranceExpiry: insurance === "yes" ? insuranceExpiry || null : null,
      availability: [...avail], travel: travel || null,
    };
    try {
      const r = await fetch("/api/crew-signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, form: "tws", worksFor: "tws", workerType: "freelancer", startedAt, tws, ...(policy ? { hsPolicy: readPolicy, hsPolicyToken: policy.publicToken } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "That didn't send. Try again.");
      else setDone(d.message ?? "Nearly there: check your email.");
    } catch {
      setError("That didn't send. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ ...page, ...(tokens as CSSProperties) }} className={brandFonts}>
      <div style={card}>
        <span style={{ alignSelf: "flex-start", background: v("--tws-ground"), padding: "4px 8px" }}>
          <img src="/email/tws-logo.png" alt="TWS – The Workshop Stoke" style={{ height: 40, width: "auto", display: "block" }} />
        </span>
        <p style={kicker}>Freelancer sign-up</p>
        <h1 style={title}>Freelance at TWS</h1>
        {done ? <div role="status" style={okBox}>{done}</div> : (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={hint}>For makers and builders who&apos;d like freelance work in our scenery workshop in Stoke-on-Trent. Tell us what you do and what you hold. We&apos;ll check your email, then someone from the workshop will look at your details. We don&apos;t ask for anything private here.</p>

            <label style={label}>Your name<input required style={input} value={f.name} onChange={set("name")} maxLength={80} autoComplete="name" /></label>
            <label style={label}>Email<input required type="email" style={input} value={f.email} onChange={set("email")} maxLength={200} autoComplete="email" /></label>
            <label style={label}>Mobile<input type="tel" style={input} value={f.phone} onChange={set("phone")} maxLength={30} autoComplete="tel" /></label>
            <label style={label}>Your main trade
              <input required list="join-tws-trades" style={input} value={f.discipline} onChange={set("discipline")} maxLength={40} placeholder="e.g. Scenic Carpenter" />
              <datalist id="join-tws-trades">{TWS_TRADES.map(m => <option key={m} value={m} />)}</datalist>
            </label>
            <label style={label}>Anything else you do<input style={input} value={f.skills} onChange={set("skills")} maxLength={300} placeholder="Separate with commas, e.g. Welder, Scenic Artist" /></label>
            <label style={label}>Where are you based?<input style={input} value={f.basedIn} onChange={set("basedIn")} maxLength={60} placeholder="Town or city" /></label>
            <label style={label}>Your company, if you invoice through one<input style={input} value={f.company} onChange={set("company")} maxLength={80} /></label>

            <fieldset style={box}>
              <legend style={legend}>Tickets and cards</legend>
              <p style={hint}>Tick what you hold and when it runs out. Bring the cards on your first day.</p>
              {lists.tickets.map(t => (
                <div key={t.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <label style={tick}>
                    <input type="checkbox" style={check} checked={t.id in tickets} onChange={() => setTickets(x => { const y = { ...x }; if (t.id in y) delete y[t.id]; else y[t.id] = ""; return y; })} />
                    <span>{t.name}</span>
                  </label>
                  {t.id in tickets && (
                    <label style={{ ...label, fontWeight: 400, paddingLeft: 30 }}>Runs out (leave blank if it doesn&apos;t)
                      <input type="date" style={input} value={tickets[t.id]} onChange={e => setTickets(x => ({ ...x, [t.id]: e.target.value }))} aria-label={`${t.name}: runs out`} />
                    </label>
                  )}
                </div>
              ))}
              {extras.map((x, i) => (
                <div key={i} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                  <label style={{ ...label, flex: "2 1 180px" }}>Other ticket<input style={input} value={x.name} maxLength={60} placeholder="e.g. Coded welder" onChange={e => setExtras(a => a.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} /></label>
                  <label style={{ ...label, flex: "1 1 140px", fontWeight: 400 }}>Runs out<input type="date" style={input} value={x.expiresAt} onChange={e => setExtras(a => a.map((y, j) => (j === i ? { ...y, expiresAt: e.target.value } : y)))} /></label>
                  <button type="button" style={{ ...smallButton, alignSelf: "flex-end" }} onClick={() => setExtras(a => a.filter((_, j) => j !== i))} aria-label={`Remove ${x.name || "this ticket"}`}>Remove</button>
                </div>
              ))}
              {extras.length < 8 && <button type="button" style={smallButton} onClick={() => setExtras(a => [...a, { name: "", expiresAt: "" }])}>+ Another ticket</button>}
            </fieldset>

            {lists.machines.length > 0 && (
              <fieldset style={box}>
                <legend style={legend}>Machines you&apos;ve used</legend>
                <p style={hint}>Tick any you&apos;ve used before. We&apos;ll still induct you on our machines before you use them.</p>
                {lists.machines.map(m => (
                  <label key={m.id} style={tick}><input type="checkbox" style={check} checked={machines.has(m.id)} onChange={() => setMachines(s => toggle(s, m.id))} /><span>{m.name}</span></label>
                ))}
              </fieldset>
            )}

            <fieldset style={box}>
              <legend style={legend}>Tools and transport</legend>
              {([["ownTools", "I bring my own hand tools"], ["ownPowerTools", "I bring my own power tools"], ["licence", "I hold a full UK driving licence"], ["ownVan", "I have my own van"]] as const).map(([k, l]) => (
                <label key={k} style={tick}><input type="checkbox" style={check} checked={kit[k]} onChange={() => setKit(x => ({ ...x, [k]: !x[k] }))} /><span>{l}</span></label>
              ))}
            </fieldset>

            <fieldset style={box}>
              <legend style={legend}>Public liability insurance</legend>
              <div role="radiogroup" aria-label="Do you have public liability insurance?" style={{ display: "flex", gap: 20, flexWrap: "wrap" }}>
                <label style={tick}><input type="radio" name="insurance" style={check} checked={insurance === "yes"} onChange={() => setInsurance("yes")} /><span>I have it</span></label>
                <label style={tick}><input type="radio" name="insurance" style={check} checked={insurance === "no"} onChange={() => setInsurance("no")} /><span>Not yet</span></label>
              </div>
              {insurance === "yes" && <label style={{ ...label, fontWeight: 400 }}>When does it run out?<input type="date" style={input} value={insuranceExpiry} onChange={e => setInsuranceExpiry(e.target.value)} /></label>}
              <p style={hint}>You&apos;ll need it to work with us. We&apos;ll ask for a copy of the certificate once you&apos;re on our list.</p>
            </fieldset>

            <fieldset style={box}>
              <legend style={legend}>When you&apos;re free</legend>
              {(Object.keys(TWS_AVAILABILITY) as TwsAvailability[]).map(k => (
                <label key={k} style={tick}><input type="checkbox" style={check} checked={avail.has(k)} onChange={() => setAvail(s => toggle(s, k))} /><span>{TWS_AVAILABILITY[k]}</span></label>
              ))}
              <label style={label}>How far are you from the workshop?
                <select style={input} value={travel} onChange={e => setTravel(e.target.value as TwsTravel | "")}>
                  <option value="">Choose…</option>
                  {(Object.keys(TWS_TRAVEL) as TwsTravel[]).map(k => <option key={k} value={k}>{TWS_TRAVEL[k]}</option>)}
                </select>
              </label>
            </fieldset>

            <label style={label}>Anything else we should know<textarea rows={3} style={input} value={f.message} onChange={set("message")} maxLength={1000} placeholder="Experience, shows or venues you've built for, a link to your work" /></label>
            {/* People never see this; bots fill it in */}
            <input tabIndex={-1} aria-hidden="true" autoComplete="off" value={f.website} onChange={set("website")} style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
            <label style={tick}>
              <input type="checkbox" style={check} checked={f.agree} onChange={set("agree")} />
              <span>TWS (The Workshop Stoke, part of Production Solutions Group) can keep these details to offer me work. I can ask for them to be deleted at any time.</span>
            </label>
            {policy && (
              <label style={tick}>
                <input type="checkbox" required style={check} checked={readPolicy} onChange={e => setReadPolicy(e.target.checked)} />
                <span>I&apos;ve read the group&apos;s <a href="/hs-policy" target="_blank" rel="noopener noreferrer" style={link}>Health and Safety Policy</a> (version {policy.number}) and will follow it.</span>
              </label>
            )}
            {error && <div role="alert" style={errorBox}>{error}</div>}
            <button disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "Sending…" : "Send"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
