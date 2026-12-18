"use client";

import { useEffect, useState } from "react";
import { showCode } from "@/lib/tvPairingCore";

const KEY = "psg-tv-link"; // the screen link this TV was given, so typing hub…/tv again goes straight there
const font = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";

export default function TvPair() {
  const [code, setCode] = useState<string | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    const fresh = new URLSearchParams(location.search).has("new");
    try {
      if (fresh) localStorage.removeItem(KEY);
      const saved = localStorage.getItem(KEY);
      if (saved && /^tv_[A-Za-z0-9_-]{32}$/.test(saved)) { location.replace(`/tv/${saved}`); return; }
    } catch { /* no storage on this TV: just pair each time */ }

    let device = "", timer: ReturnType<typeof setTimeout> | undefined, stop = false;
    async function start() {
      try {
        const r = await fetch("/api/tv/pair", { method: "POST" });
        const d = await r.json();
        device = d.device; setCode(d.code); setProblem("");
        timer = setTimeout(check, 4000);
      } catch { setProblem("Can't reach the Hub. Trying again…"); timer = setTimeout(start, 10000); }
    }
    async function check() {
      if (stop) return;
      try {
        const d = await (await fetch(`/api/tv/pair?device=${encodeURIComponent(device)}`)).json();
        if (d.token) {
          try { localStorage.setItem(KEY, d.token); } catch { /* fine */ }
          location.replace(`/tv/${d.token}`);
          return;
        }
        if (d.gone) { start(); return; } // the code ran out: show a new one
        setProblem("");
      } catch { setProblem("Can't reach the Hub. Trying again…"); }
      timer = setTimeout(check, 4000);
    }
    start();
    return () => { stop = true; if (timer) clearTimeout(timer); };
  }, []);

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#05070d", color: "#c9cfdc", fontFamily: font, textAlign: "center", padding: 40 }}>
      <div>
        <div style={{ fontSize: "clamp(22px, 2.6vw, 44px)", color: "#fff", fontWeight: 700 }}>Link this TV to the PSG Hub</div>
        <div aria-live="polite" style={{ fontSize: "clamp(64px, 12vw, 200px)", fontWeight: 800, letterSpacing: "0.08em", color: "#fff", margin: "0.25em 0", fontVariantNumeric: "tabular-nums" }}>{code ? showCode(code) : "· · ·"}</div>
        <p style={{ fontSize: "clamp(16px, 1.8vw, 30px)", maxWidth: "36em", margin: "0 auto", lineHeight: 1.4 }}>
          On your phone or computer, open the Hub, go to <b style={{ color: "#fff" }}>TV screens</b>, pick this screen and press <b style={{ color: "#fff" }}>Link a TV</b>. Type the code above and this TV will show the screen.
        </p>
        <p style={{ fontSize: "clamp(13px, 1.2vw, 20px)", marginTop: 24, opacity: 0.7 }}>{problem || "The code changes every 15 minutes."}</p>
      </div>
    </div>
  );
}
