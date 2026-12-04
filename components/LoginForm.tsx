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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const result = await signIn("credentials", {
      email,
      password,
      redirect: false,
    });
    setLoading(false);
    if (result?.error) {
      setError("Incorrect email or password.");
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

  // A company's own sign-in page (e.g. /tws), in its workshop look: a night-dark panel with a faint
  // drawing grid and the company's name on the left, warm paper with the logo and the form on the right.
  // On a phone the panel becomes a band across the top.
  if (brand) {
    const ink = "#24272b", muted = "#5b5f66", line = "#ddd6ca", night = "#1f2226";
    const field: React.CSSProperties = { backgroundColor: "#fff", borderColor: line, color: ink, ["--tw-ring-color" as string]: brand.accent };
    const fieldCls = "w-full rounded-md px-3.5 py-3 text-[15px] border focus:outline-none focus:ring-2 transition-shadow";
    const grid: React.CSSProperties = {
      backgroundColor: night,
      backgroundImage: `linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px),
        linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px),
        radial-gradient(120% 80% at 0% 100%, ${brand.accent}33, transparent 60%)`,
      backgroundSize: "96px 96px, 96px 96px, 24px 24px, 24px 24px, 100% 100%",
    };
    const words = brand.name.split(" ");
    return (
      <div className="fixed inset-0 flex flex-col md:flex-row overflow-y-auto" style={{ backgroundColor: "#f5f2ec", color: ink, zIndex: 100, colorScheme: "light" }}>
        {/* The workshop panel */}
        <div className="relative md:w-[46%] md:min-h-full flex flex-col justify-between px-6 py-6 md:px-12 md:py-12 overflow-hidden" style={{ ...grid, color: "#f3efe8" }}>
          <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em]" style={{ color: "#c9ccd1" }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: brand.accent }} />
            PSG Hub
          </div>
          <div className="hidden md:block">
            {brand.logo
              ? <div className="inline-flex rounded-xl p-6 lg:p-8 shadow-2xl" style={{ backgroundColor: "#f5f2ec", boxShadow: `0 24px 60px rgba(0,0,0,0.45), 0 0 0 1px ${brand.accent}55` }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={brand.logo} alt={`${brand.name} logo`} className="h-32 lg:h-40 w-auto max-w-[320px] object-contain" />
                </div>
              : <h2 className="font-extrabold leading-[0.95] tracking-tight" style={{ fontSize: "clamp(2.6rem, 4.6vw, 4.4rem)", textWrap: "balance" }}>
                  {words.slice(0, -1).join(" ")}{words.length > 1 ? " " : ""}<span style={{ color: brand.accent }}>{words[words.length - 1]}</span>
                </h2>}
            <div className="mt-6 flex items-center gap-3 text-xs" style={{ color: "#c9ccd1" }}>
              {/* a dimension line, as on a workshop drawing */}
              <span className="relative block h-3 w-16 lg:w-28 shrink-0" aria-hidden>
                <span className="absolute left-0 right-0 top-1/2 h-px" style={{ backgroundColor: brand.accent }} />
                <span className="absolute left-0 top-0 h-3 w-px" style={{ backgroundColor: brand.accent }} />
                <span className="absolute right-0 top-0 h-3 w-px" style={{ backgroundColor: brand.accent }} />
              </span>
              Builds, planner and workshop tools
            </div>
          </div>
          {brand.logo && (
            <div className="md:hidden mt-4 self-center inline-flex rounded-lg p-3" style={{ backgroundColor: "#f5f2ec", boxShadow: `0 0 0 1px ${brand.accent}55` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={brand.logo} alt={`${brand.name} logo`} className="h-16 w-auto max-w-[200px] object-contain" />
            </div>
          )}
          <p className="hidden md:block text-xs" style={{ color: "#9a9ea5" }}>Part of Production Solutions Group</p>
        </div>

        {/* The form */}
        <div className="flex-1 flex items-center justify-center px-5 py-10 md:py-12">
          <div className="w-full max-w-[380px]">
            {!brand.logo && <div className="md:hidden flex justify-center mb-8 text-3xl font-extrabold tracking-tight">{brand.name}</div>}
            <h1 className="text-2xl md:text-[28px] font-bold tracking-tight mb-1.5">Welcome back</h1>
            <p className="text-sm mb-7" style={{ color: muted }}>Sign in to {brand.name}.</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="tws-email" className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: muted }}>Email</label>
                <input id="tws-email" required type="email" autoFocus autoComplete="email" className={fieldCls} style={field} value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div>
                <label htmlFor="tws-password" className="block text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: muted }}>Password</label>
                <input id="tws-password" required type="password" autoComplete="current-password" className={fieldCls} style={field} value={password} onChange={e => setPassword(e.target.value)} />
              </div>

              {error && <p className="text-sm rounded-md px-3 py-2 border" style={{ backgroundColor: "#fbe9e5", borderColor: "#d99a8c", color: "#a3361f" }}>{error}</p>}

              <button type="submit" disabled={loading} className="group w-full flex items-center justify-center gap-2 text-white py-3 rounded-md text-[15px] font-semibold transition-colors disabled:opacity-50" style={{ backgroundColor: night, boxShadow: `inset 0 -3px 0 ${brand.accent}` }}>
                {loading ? "Signing in…" : <>Sign in <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span></>}
              </button>

              <p className="text-xs text-center pt-1" style={{ color: muted }}>
                Forgotten your password?{" "}
                <button type="button" className="underline font-medium" style={{ color: brand.accentInk }} onClick={() => setShowForgot(v => !v)}>Get help</button>
              </p>
              {showForgot && (
                <p className="text-xs rounded-md px-3 py-2 text-center" style={{ backgroundColor: "#ece6db", color: muted }}>
                  Ask your manager, or an admin at PSG, to reset your password.
                </p>
              )}
            </form>
            <p className="md:hidden text-xs text-center mt-10" style={{ color: muted }}>Part of Production Solutions Group</p>
          </div>
        </div>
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
              <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Email</label>
              <input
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
              <label className="block text-sm font-medium mb-1" style={{ color: "var(--psg-muted)" }}>Password</label>
              <input
                required
                type="password"
                autoComplete="current-password"
                className={inp}
                style={inpStyle}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="text-sm text-red-400 bg-red-900/20 border border-red-800/40 rounded px-3 py-2">{error}</p>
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
              <span className="underline cursor-pointer" onClick={() => setShowForgot(v => !v)}>
                Get help
              </span>
            </p>
            {showForgot && (
              <p className="text-xs rounded px-3 py-2 text-center" style={{ backgroundColor: "rgba(255,255,255,0.05)", color: "var(--psg-muted)" }}>
                Ask an admin to reset your password in <strong style={{ color: "var(--psg-text)" }}>Admin → Users</strong>.
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
