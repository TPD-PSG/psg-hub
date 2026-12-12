"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";

/** A company space's sign-in look (e.g. /tws): its name, logo and colours, and where to go afterwards. */
export type LoginBrand = { name: string; shortName: string; logo: string | null; accent: string; accentInk: string; home: string };

export function LoginForm({ brand }: { brand?: LoginBrand }) {
  const params = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  // Two-step sign-in (13 Dec 2026): after the password, staff type their authenticator app's code
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    // The button always comes back, even if the Hub can't be reached (round 4 audit)
    let result: Awaited<ReturnType<typeof signIn>> | null = null;
    try {
      result = await signIn("credentials", { email, password, ...(needCode ? { code } : {}), redirect: false });
    } catch {
      setLoading(false);
      setError("Couldn't reach the Hub. Check your connection and try again.");
      return;
    }
    const why = (result as { code?: string } | null)?.code;
    if (result?.error && why === "two-step") {
      setLoading(false);
      setNeedCode(true);
      setCode("");
    } else if (result?.error && why === "two-step-wrong") {
      setLoading(false);
      setError("That code isn't right. Type the code showing in your authenticator app now, or a recovery code.");
    } else if (!result || result.error) {
      setLoading(false);
      setNeedCode(false);
      setError("That email and password don't match. Check them and try again.");
    } else {
      // A full page load into the Hub, so it arrives signed in straight away (roadmap, 30 Nov: the
      // sign-in page used to sit there until refreshed). Only our own pages, never another site.
      const home = brand?.home ?? "/";
      const back = params.get("callbackUrl") ?? home;
      let dest = home;
      try { const u = new URL(back, window.location.origin); if (u.origin === window.location.origin && !u.pathname.startsWith("/login")) dest = u.pathname + u.search + u.hash; } catch { /* go home */ }
      window.location.assign(dest);
    }
  }

  // A company's own sign-in page (e.g. /tws), in the same look as its space in the Hub: the night top
  // bar with the accent rule and logo tiles, warm paper, square cards and Montserrat with wide Josefin caps.
  // The --tws-* tokens and fonts are set by the page around this.
  if (brand) {
    const caps: React.CSSProperties = { fontFamily: "var(--tws-caps-font), var(--tws-font), sans-serif", letterSpacing: "0.3em", textTransform: "uppercase" };
    const fieldCls = "w-full px-3.5 py-3 text-[15px] focus:outline-none focus:ring-2";
    const field: React.CSSProperties = { background: "var(--tws-field, #fff)", color: "var(--tws-ink)", border: "1px solid var(--tws-line)", borderRadius: 0, ["--tw-ring-color" as string]: "var(--tws-accent)" };
    const hour = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }));
    const greeting = hour < 12 ? "Morning" : hour < 18 ? "Afternoon" : "Evening";
    const logoTile = (h: string) => brand.logo
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={brand.logo} alt={`${brand.name} logo`} className={`${h} w-auto object-contain`} />
      : <span className="font-extrabold">{brand.shortName}</span>;
    return (
      <div className="fixed inset-0 overflow-y-auto flex flex-col" style={{ background: "var(--tws-ground)", color: "var(--tws-ink)", zIndex: 100, colorScheme: "light", fontFamily: "var(--tws-font), system-ui, sans-serif" }}>
        {/* Top bar, as in the space */}
        <header className="h-16 shrink-0 flex items-center justify-between gap-3 px-4 sm:px-8" style={{ background: "var(--tws-night)", borderBottom: "4px solid var(--tws-accent)" }}>
          <div className="flex items-center gap-3 min-w-0">
            <span className="bg-white px-2 py-1 flex shrink-0"><Image src="/psg-logo.png" alt="Production Solutions Group" width={56} height={36} className="object-contain" /></span>
            <span className="flex px-2 py-1 shrink-0 max-w-[120px]" style={{ background: "var(--tws-ground)" }}>{logoTile("h-9")}</span>
            <span className="hidden sm:block truncate text-xs" style={{ ...caps, color: "var(--tws-accent-light)" }}>{brand.name}</span>
          </div>
          <span className="text-xs" style={{ ...caps, letterSpacing: "0.25em", color: "var(--tws-nav-ink)" }}>PSG Hub</span>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-14 grid gap-8 lg:gap-12 lg:grid-cols-[1.15fr_1fr] items-center">
          {/* Welcome, like the space's home page */}
          <section className="flex flex-col gap-6 min-w-0">
            <div className="flex justify-center lg:justify-start">{logoTile("h-28 sm:h-36 lg:h-44 max-w-full")}</div>
            <div className="flex flex-col gap-2 text-center lg:text-left">
              <span className="text-xs" style={{ ...caps, color: "var(--tws-accent-ink)" }}>{brand.name}</span>
              <h2 className="m-0 font-extrabold tracking-tight" style={{ fontSize: "clamp(1.9rem, 3.6vw, 2.8rem)", lineHeight: 1.1, textWrap: "balance" }}>{greeting}. Sign in to the workshop.</h2>
              <p className="text-[15px] m-0" style={{ color: "var(--tws-muted)" }}>Builds, the planner, materials and everything else for the shop floor, in one place.</p>
            </div>
          </section>

          {/* Sign in, as a space card */}
          <section className="w-full max-w-md mx-auto lg:mx-0 lg:justify-self-end" style={{ background: "var(--tws-card)", border: "1px solid var(--tws-line)", borderTop: "6px solid var(--tws-char)" }}>
            <div className="p-6 sm:p-8">
              <span className="text-[11px]" style={{ ...caps, color: "var(--tws-accent-ink)" }}>Staff and crew</span>
              <h1 className="mt-2 mb-6 text-2xl font-extrabold">Sign in</h1>
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div>
                  <label htmlFor="tws-email" className="block text-xs font-semibold mb-1.5" style={{ color: "var(--tws-muted)" }}>Email</label>
                  <input id="tws-email" required type="email" autoFocus autoComplete="email" className={fieldCls} style={field} value={email} onChange={e => setEmail(e.target.value)} />
                </div>
                <div>
                  <label htmlFor="tws-password" className="block text-xs font-semibold mb-1.5" style={{ color: "var(--tws-muted)" }}>Password</label>
                  <input id="tws-password" required type="password" autoComplete="current-password" className={fieldCls} style={field} value={password} onChange={e => setPassword(e.target.value)} />
                </div>
                {needCode && (
                  <div>
                    <label htmlFor="tws-code" className="block text-xs font-semibold mb-1.5" style={{ color: "var(--tws-muted)" }}>Code from your authenticator app</label>
                    <input id="tws-code" required autoFocus inputMode="numeric" autoComplete="one-time-code" className={fieldCls} style={field} value={code} onChange={e => setCode(e.target.value.slice(0, 12))} />
                    <p className="text-xs mt-1.5 m-0" style={{ color: "var(--tws-muted)" }}>Lost your phone? Type one of your recovery codes instead.</p>
                  </div>
                )}
                {error && <p role="alert" className="text-sm px-3 py-2 m-0" style={{ background: "var(--tws-bad-bg)", border: "1px solid var(--tws-bad-line)", color: "var(--tws-bad-ink)" }}>{error}</p>}
                <button type="submit" disabled={loading} className="group w-full flex items-center justify-center gap-2 py-3.5 text-[15px] font-bold transition-opacity hover:opacity-90 disabled:opacity-50"
                  style={{ background: "var(--tws-char)", color: "var(--tws-on-char, #fff)", border: "2px solid var(--tws-char)", boxShadow: "inset 0 -4px 0 var(--tws-accent)" }}>
                  {loading ? "Signing in…" : <>Sign in <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span></>}
                </button>
                <p className="text-xs text-center m-0" style={{ color: "var(--tws-muted)" }}>
                  Forgotten your password?{" "}
                  <button type="button" className="underline font-semibold" style={{ color: "var(--tws-accent-ink)" }} aria-expanded={showForgot} onClick={() => setShowForgot(v => !v)}>Get help</button>
                </p>
                {showForgot && <p className="text-xs px-3 py-2 text-center m-0" style={{ background: "var(--tws-tint-2)", color: "var(--tws-muted)" }}>Ask your manager, or an admin at PSG, to reset your password.</p>}
              </form>
            </div>
          </section>
        </main>

        <footer className="shrink-0 px-4 sm:px-8 py-4 flex items-center justify-center sm:justify-between gap-3 flex-wrap text-xs" style={{ background: "var(--tws-night)", color: "var(--tws-night-muted)" }}>
          <span className="flex items-center gap-2.5">
            <span className="bg-white px-1 py-0.5 flex"><Image src="/psg-logo.png" alt="" width={30} height={20} className="object-contain" /></span>
            Part of Production Solutions Group
          </span>
          <span style={{ ...caps, letterSpacing: "0.25em", color: "var(--tws-accent-light)" }}>{brand.shortName}</span>
        </footer>
      </div>
    );
  }

  const inp = "w-full rounded px-3 py-2.5 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
  const inpStyle = { backgroundColor: "rgba(255,255,255,0.05)", borderColor: "rgba(255,255,255,0.15)" };

  return (
    <div className="fixed inset-0 flex items-center justify-center p-4" style={{ backgroundColor: "var(--psg-dark-bg)", zIndex: 100 }}>
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-8">
          <div className="bg-white rounded px-4 py-2">
            <Image src="/psg-logo.png" alt="Production Solutions Group" width={120} height={76} className="object-contain" priority />
          </div>
        </div>

        <div className="rounded-xl border p-8 shadow-2xl" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <h1 className="text-xl font-bold text-white mb-1">Sign in</h1>
          <p className="text-sm mb-6" style={{ color: "var(--psg-muted)" }}>PSG Hub</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="psg-email" className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Email</label>
              <input
                id="psg-email"
                required
                type="email"
                autoFocus
                autoComplete="email"
                className={inp}
                style={inpStyle}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="psg-password" className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Password</label>
              <input
                id="psg-password"
                required
                type="password"
                autoComplete="current-password"
                className={inp}
                style={inpStyle}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {needCode && (
              <div>
                <label htmlFor="psg-code" className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Code from your authenticator app</label>
                <input id="psg-code" required autoFocus inputMode="numeric" autoComplete="one-time-code" className={inp} style={inpStyle} value={code} onChange={(e) => setCode(e.target.value.slice(0, 12))} />
                <p className="text-xs mt-1" style={{ color: "var(--psg-muted)" }}>Lost your phone? Type one of your recovery codes instead.</p>
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded px-3 py-2">{error}</p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full text-white py-2.5 rounded text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "var(--psg-blue)" }}
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>

            <p className="text-xs text-center" style={{ color: "var(--psg-muted)" }}>
              Forgotten your password?{" "}
              <button type="button" className="underline" aria-expanded={showForgot} onClick={() => setShowForgot(v => !v)}>
                Get help
              </button>
            </p>
            {showForgot && (
              <p className="text-xs rounded px-3 py-2 text-center" style={{ backgroundColor: "rgba(255,255,255,0.05)", color: "var(--psg-muted)" }}>
                Ask a Hub admin to reset it for you. They can do it from <strong style={{ color: "var(--psg-text)" }}>Admin › Users</strong>.
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
