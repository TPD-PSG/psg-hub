"use client";

// Two-step sign-in (13 Dec 2026, round 5 audit): staff scan a QR code into an authenticator app, type
// the code it shows, and keep ten recovery codes. Until then this is the only page they can open.
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSession, signOut } from "next-auth/react";

type State = { on: boolean; onAt: string | null; needed: boolean; recoveryLeft: number };

// The same look as the sign-in page: dark card, PSG blue buttons
const btn = "px-5 py-2.5 tsr font-semibold text-sm transition-opacity hover:opacity-90 disabled:opacity-40";
const primary: React.CSSProperties = { backgroundColor: "var(--nl-accent, var(--psg-blue))", color: "var(--nl-accent-ink, #fff)" };
const ghost: React.CSSProperties = { border: "1px solid var(--nl-border, rgba(255,255,255,0.2))", color: "var(--nl-text, var(--psg-text))" };
const muted: React.CSSProperties = { color: "var(--nl-text-muted, var(--psg-muted))" };
// Small capital labels: the new look's caps font where it's on (the rest of the Hub's fonts come from nl-page)
const caps: React.CSSProperties = { color: "var(--nl-text-muted, var(--psg-muted))", fontFamily: "var(--nl-caps-font, inherit)", letterSpacing: "0.18em" };
const STEPS = ["Get an app", "Scan the code", "Type its code", "Save recovery codes"];

function Shield() {
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 2.5 4 5.5v6c0 5 3.4 8.8 8 10 4.6-1.2 8-5 8-10v-6l-8-3Z" fill="var(--nl-accent, var(--psg-blue))" fillOpacity="0.18" stroke="var(--nl-accent, var(--psg-blue))" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="m8.5 12 2.4 2.4 4.6-4.8" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Steps({ at }: { at: number }) {
  return (
    <ol className="grid grid-cols-4 gap-2 m-0 p-0 list-none" aria-label="Setting up">
      {STEPS.map((t, i) => (
        <li key={t} className="flex flex-col gap-1.5" aria-current={i === at ? "step" : undefined}>
          <span className="h-1 tsr" style={{ background: i <= at ? "var(--nl-accent, var(--psg-blue))" : "rgba(255,255,255,0.12)" }} />
          <span className="text-[11px] leading-tight" style={{ color: i === at ? "var(--nl-text, var(--psg-text))" : "var(--nl-text-muted, var(--psg-muted))", fontWeight: i === at ? 700 : 400 }}>{t}</span>
        </li>
      ))}
    </ol>
  );
}

export default function TwoStepSetup() {
  const { update } = useSession();
  const [st, setSt] = useState<State | null>(null);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = () => fetch("/api/two-step").then(r => r.json()).then(setSt).catch(() => setError("Couldn't reach the Hub"));
  useEffect(() => { load(); }, []);

  async function post(body: object) {
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/two-step", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? "Something went wrong"); return null; }
      return j;
    } finally { setBusy(false); }
  }

  const start = async () => { const j = await post({ action: "start" }); if (j) { setSetup(j); setCode(""); } };
  const confirm = async () => {
    const j = await post({ action: "confirm", code });
    if (j) { setCodes(j.codes); setSetup(null); setCode(""); await update({}); load(); }
  };
  const newCodes = async () => { const j = await post({ action: "recovery", code }); if (j) { setCodes(j.codes); setCode(""); load(); } };
  // A full page load, not a client-side link: the router may still hold "/ → set-up page" from before
  const goToHub = async () => {
    setBusy(true);
    try { await update({}); } catch { /* the Hub re-reads two-step on the next page anyway */ }
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load on purpose (see above)
    window.location.assign("/");
  };
  const copy = async () => {
    if (!codes) return;
    try { await navigator.clipboard.writeText(codes.join("\n")); setCopied(true); } catch { /* select them by hand */ }
  };

  const codeField = (
    <input value={code} onChange={e => setCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus
      aria-label="6-figure code from the app" placeholder="000000" className="w-44 px-3 py-3 tsr text-center text-2xl font-bold tracking-[0.35em] text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
      style={{ backgroundColor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.18)" }} />
  );
  const at = codes ? 3 : setup ? 1 : 0;
  const settingUp = st && !st.on || !!codes;

  return (
    <div className="nl-page fixed inset-0 overflow-y-auto flex items-start sm:items-center justify-center px-4 py-10" style={{ backgroundColor: "var(--nl-bg, var(--psg-dark-bg))", zIndex: 100 }}>
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex justify-center">
          <div className="bg-white tsr px-4 py-2"><Image src="/psg-logo.png" alt="Production Solutions Group" width={110} height={70} className="object-contain" priority /></div>
        </div>

        <style>{`.tsr{border-radius:var(--nl-radius,10px)}`}</style>
        <section className="tsr border p-7 sm:p-8 shadow-2xl flex flex-col gap-6" style={{ backgroundColor: "var(--nl-panel, var(--psg-card-bg))", borderColor: "var(--nl-border, var(--psg-card-border))", color: "var(--nl-text, var(--psg-text))" }}>
          <header className="flex items-center gap-4">
            <Shield />
            <div>
              <h1 className="text-xl font-bold text-white m-0">Two-step sign-in</h1>
              <p className="text-sm m-0 mt-0.5" style={muted}>{st?.on && !codes ? "On for your login" : "Your password, plus a code from your phone"}</p>
            </div>
          </header>

          {settingUp && <Steps at={at} />}
          {!st && !error && <p className="m-0 text-sm" style={muted}>Loading…</p>}

          {codes && (
            <div className="flex flex-col gap-4">
              <div>
                <p className="m-0 font-semibold text-white">It&apos;s on. Now keep these recovery codes safe.</p>
                <p className="m-0 mt-1 text-sm" style={muted}>If you lose your phone, each one signs you in once instead of the app&apos;s code. Put them in 1Password, or print them and file them. They won&apos;t be shown again.</p>
              </div>
              <div className="grid grid-cols-2 gap-2 p-4 tsr font-mono text-[15px] select-all" style={{ backgroundColor: "rgba(255,255,255,0.05)", border: "1px dashed rgba(255,255,255,0.2)" }}>
                {codes.map(c => <span key={c} className="text-center py-1 text-white">{c}</span>)}
              </div>
              <div className="flex gap-3 flex-wrap">
                <button type="button" className={btn} style={ghost} onClick={copy}>{copied ? "Copied ✓" : "Copy them"}</button>
                <button type="button" className={btn} style={primary} disabled={busy} onClick={goToHub}>I&apos;ve saved them → go to the Hub</button>
              </div>
            </div>
          )}

          {st && !codes && !st.on && !setup && (
            <div className="flex flex-col gap-5">
              <p className="m-0 text-[15px] leading-relaxed">{st.needed ? "Every PSG staff login now signs in with a password and a 6-figure code from an app on your phone. It takes about a minute to set up." : "Sign in with a password and a 6-figure code from an app on your phone."}</p>
              <div className="flex flex-col gap-2">
                <p className="m-0 text-xs font-semibold uppercase" style={caps}>Any of these apps works</p>
                <div className="flex flex-wrap gap-2">
                  {["Microsoft Authenticator", "Google Authenticator", "1Password"].map(a => (
                    <span key={a} className="text-sm px-3 py-1.5 tsr" style={{ backgroundColor: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)" }}>{a}</span>
                  ))}
                </div>
                <p className="m-0 text-xs" style={muted}>Get one from the App Store or Google Play first if you haven&apos;t got one.</p>
              </div>
              <button type="button" disabled={busy} className={`${btn} w-full py-3`} style={primary} onClick={start}>{busy ? "One moment…" : "I've got an app: set it up"}</button>
            </div>
          )}

          {setup && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col sm:flex-row gap-5 items-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made by the Hub */}
                <img src={setup.qr} alt="QR code for your authenticator app" width={176} height={176} className="bg-white p-2 tsr shrink-0" />
                <div className="flex flex-col gap-2 text-sm">
                  <p className="m-0 text-[15px] text-white font-semibold">Scan this with your app</p>
                  <p className="m-0" style={muted}>In the app, tap <b style={{ color: "var(--nl-text, var(--psg-text))" }}>+</b> (add account), choose to scan a QR code, and point your phone at this.</p>
                  <details>
                    <summary className="cursor-pointer underline" style={muted}>Can&apos;t scan it?</summary>
                    <p className="m-0 mt-2" style={muted}>Choose “enter a key” in the app and type:</p>
                    <code className="block mt-1 p-2 tsr break-all select-all text-white" style={{ backgroundColor: "rgba(255,255,255,0.06)" }}>{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
                  </details>
                </div>
              </div>
              <form className="flex flex-col gap-3 pt-5" style={{ borderTop: "1px solid rgba(255,255,255,0.1)" }} onSubmit={e => { e.preventDefault(); confirm(); }}>
                <label className="text-sm font-semibold text-white">Type the 6-figure code the app shows for PSG Hub</label>
                <div className="flex gap-3 items-center flex-wrap">
                  {codeField}
                  <button type="submit" disabled={busy || code.length !== 6} className={btn} style={primary}>{busy ? "Checking…" : "Turn it on"}</button>
                </div>
              </form>
            </div>
          )}

          {st && !codes && st.on && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="tsr p-3" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
                  <p className="m-0 text-xs uppercase" style={caps}>On since</p>
                  <p className="m-0 mt-1 font-semibold text-white">{st.onAt ? new Date(st.onAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}</p>
                </div>
                <div className="tsr p-3" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
                  <p className="m-0 text-xs uppercase" style={caps}>Recovery codes left</p>
                  <p className="m-0 mt-1 font-semibold" style={{ color: st.recoveryLeft <= 2 ? "#fbbf24" : "#fff" }}>{st.recoveryLeft} of 10</p>
                </div>
              </div>
              <form className="flex flex-col gap-3" onSubmit={e => { e.preventDefault(); newCodes(); }}>
                <label className="text-sm" style={muted}>Need new recovery codes? Type the app&apos;s code now (the old ones stop working).</label>
                <div className="flex gap-3 items-center flex-wrap">
                  {codeField}
                  <button type="submit" disabled={busy || code.length !== 6} className={btn} style={ghost}>New recovery codes</button>
                </div>
              </form>
              <p className="m-0 text-xs" style={muted}>Lost your phone? Ask an admin to reset it in Admin › Users, then set it up again.</p>
              <Link href="/" className={`${btn} self-start`} style={primary}>Back to the Hub</Link>
            </div>
          )}

          {error && <p role="alert" className="m-0 text-sm text-red-400 bg-red-900/20 border border-red-800/40 tsr px-3 py-2">{error}</p>}
        </section>

        {st && !st.on && st.needed && !codes && (
          <button type="button" className="text-sm underline self-center" style={muted} onClick={() => signOut({ callbackUrl: "/login" })}>Sign out</button>
        )}
      </div>
    </div>
  );
}
