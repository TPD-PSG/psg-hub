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

  // A company's own sign-in page (e.g. /tws): its workshop look – warm paper, charcoal ink, its colour as the accent
  if (brand) {
    const ink = "#24272b", muted = "#5b5f66", line = "#ddd6ca";
    const field: React.CSSProperties = { backgroundColor: "#fff", borderColor: line, color: ink, ["--tw-ring-color" as string]: brand.accent };
    const fieldCls = "w-full rounded px-3 py-2.5 text-sm border focus:outline-none focus:ring-2";
    return (
      <div className="fixed inset-0 flex items-center justify-center p-4 overflow-y-auto" style={{ backgroundColor: "#f5f2ec", color: ink, zIndex: 100, colorScheme: "light" }}>
        <div className="w-full max-w-sm py-8">
          <div className="flex flex-col items-center gap-3 mb-8">
            {brand.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={brand.logo} alt={`${brand.name} logo`} className="h-20 w-auto max-w-[220px] object-contain" />
              : <div className="text-2xl font-bold tracking-tight">{brand.name}</div>}
          </div>

          <div className="rounded-xl border p-8 shadow-lg" style={{ backgroundColor: "#fff", borderColor: line, borderTop: `4px solid ${brand.accent}` }}>
            <h1 className="text-xl font-bold mb-1">Sign in</h1>
            <p className="text-sm mb-6" style={{ color: muted }}>{brand.name} on the PSG Hub</p>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="tws-email" className="block text-sm font-medium mb-1" style={{ color: muted }}>Email</label>
                <input id="tws-email" required type="email" autoFocus autoComplete="email" className={fieldCls} style={field} value={email} onChange={e => setEmail(e.target.value)} />
              </div>
              <div>
                <label htmlFor="tws-password" className="block text-sm font-medium mb-1" style={{ color: muted }}>Password</label>
                <input id="tws-password" required type="password" autoComplete="current-password" className={fieldCls} style={field} value={password} onChange={e => setPassword(e.target.value)} />
              </div>

              {error && <p className="text-sm rounded px-3 py-2 border" style={{ backgroundColor: "#fbe9e5", borderColor: "#d99a8c", color: "#a3361f" }}>{error}</p>}

              <button type="submit" disabled={loading} className="w-full text-white py-2.5 rounded text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50" style={{ backgroundColor: "#2f3236" }}>
                {loading ? "Signing in…" : "Sign in"}
              </button>

              <p className="text-xs text-center" style={{ color: muted }}>
                Forgotten your password?{" "}
                <button type="button" className="underline" style={{ color: brand.accentInk }} onClick={() => setShowForgot(v => !v)}>Get help</button>
              </p>
              {showForgot && (
                <p className="text-xs rounded px-3 py-2 text-center" style={{ backgroundColor: "#ece6db", color: muted }}>
                  Ask your manager, or an admin at PSG, to reset your password.
                </p>
              )}
            </form>
          </div>
          <p className="text-xs text-center mt-6" style={{ color: muted }}>Part of Production Solutions Group</p>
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
