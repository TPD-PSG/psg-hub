"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

type Season = "christmas" | "halloween" | "spring" | "bonfire" | "newyear" | null;
type Intensity = "light" | "normal" | "heavy";
/** "short": a burst when the Hub is first opened (once per browser session), then it stops. "always": the whole time.
 * The sign-in page always has it the whole time. */
export type SeasonDuration = "short" | "always";
/** How long the short burst lasts; the particles then fade out over about 2 seconds. */
export const BURST_SECONDS = 10;
const SHOWN_KEY = "psg-seasonal-shown";

const INTENSITY_MULTIPLIER: Record<Intensity, number> = { light: 0.4, normal: 1, heavy: 2.2 };

function getAutoSeason(): Season {
  const now = new Date();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if ((m === 12 && d >= 1) || (m === 1 && d <= 5)) return "christmas";
  if (m === 10 && d >= 25) return "halloween";
  if (m === 11 && d === 5) return "bonfire";
  if ((m === 12 && d >= 31) || (m === 1 && d <= 2)) return "newyear";
  if ((m === 3 && d >= 20) || (m === 4 && d <= 10)) return "spring";
  return null;
}

// ── Particle definitions per season ─────────────────────────────────────────

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  size: number;
  opacity: number;
  wobble: number;
  wobbleSpeed: number;
  wobbleOffset: number;
  rotation: number;
  rotSpeed: number;
  emoji?: string;
}

function makeParticle(canvas: HTMLCanvasElement, season: Season): Particle {
  const x = Math.random() * canvas.width;
  const y = -20;
  if (season === "christmas") {
    return {
      x, y,
      // Half the old speed (14 Dec 2026): it was distracting, above all on the TV screens
      vx: (Math.random() - 0.5) * 0.2,
      vy: 0.3 + Math.random() * 0.4,
      size: 2 + Math.random() * 3,
      opacity: 0.5 + Math.random() * 0.5,
      wobble: 0,
      wobbleSpeed: 0.01 + Math.random() * 0.01,
      wobbleOffset: Math.random() * Math.PI * 2,
      rotation: 0, rotSpeed: 0,
    };
  }
  if (season === "halloween") {
    const emojis = ["🦇", "🕷️", "🍂", "🍁"];
    return {
      x, y,
      vx: (Math.random() - 0.5) * 1.2,
      vy: 0.8 + Math.random() * 1,
      size: 14 + Math.random() * 10,
      opacity: 0.6 + Math.random() * 0.4,
      wobble: 0,
      wobbleSpeed: 0.03 + Math.random() * 0.03,
      wobbleOffset: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.05,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
    };
  }
  if (season === "bonfire") {
    const emojis = ["✨", "💫", "🔥", "⭐"];
    return {
      x: Math.random() * canvas.width,
      y: canvas.height + 10,
      vx: (Math.random() - 0.5) * 2,
      vy: -(2 + Math.random() * 3),
      size: 10 + Math.random() * 8,
      opacity: 0.7 + Math.random() * 0.3,
      wobble: 0,
      wobbleSpeed: 0.04 + Math.random() * 0.04,
      wobbleOffset: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.08,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
    };
  }
  if (season === "newyear") {
    const emojis = ["🎉", "🎊", "⭐", "✨", "🌟"];
    return {
      x: Math.random() * canvas.width,
      y: -20,
      vx: (Math.random() - 0.5) * 1.5,
      vy: 1 + Math.random() * 1.5,
      size: 12 + Math.random() * 10,
      opacity: 0.7 + Math.random() * 0.3,
      wobble: 0,
      wobbleSpeed: 0.03 + Math.random() * 0.03,
      wobbleOffset: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 0.06,
      emoji: emojis[Math.floor(Math.random() * emojis.length)],
    };
  }
  // spring
  const emojis = ["🌸", "🌺", "🌼", "🍃"];
  return {
    x, y,
    vx: (Math.random() - 0.5) * 0.8,
    vy: 0.5 + Math.random() * 0.7,
    size: 12 + Math.random() * 8,
    opacity: 0.5 + Math.random() * 0.5,
    wobble: 0,
    wobbleSpeed: 0.02 + Math.random() * 0.02,
    wobbleOffset: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.03,
    emoji: emojis[Math.floor(Math.random() * emojis.length)],
  };
}

const COUNTS: Record<NonNullable<Season>, number> = {
  christmas: 120,
  halloween: 30,
  spring: 25,
  bonfire: 40,
  newyear: 35,
};

/** A TV screen's own effect (14 Dec 2026): screens aren't signed in, so the feed brings the Hub's season and amount,
 * and the screen sets how long it plays (no once-a-session rule). The Hub-wide one stays off /tv/ pages. */
export type TvSeasonal = { duration: SeasonDuration; mode: string | null; intensity: string | null };

export default function SeasonalOverlay({ previewSeason, previewIntensity, previewDuration, tv }: { previewSeason?: Season | undefined; previewIntensity?: Intensity; previewDuration?: SeasonDuration; tv?: TvSeasonal } = {}) {
  const path = usePathname();
  const hiddenOnTv = !tv && (path === "/tv" || (path ?? "").startsWith("/tv/"));
  const tvDuration = tv?.duration, tvMode = tv?.mode, tvIntensity = tv?.intensity;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const preview = previewSeason !== undefined;
  // Until the settings arrive nothing shows (so a short burst that's already been seen doesn't flash)
  const [settingsSeason, setSettingsSeason] = useState<Season | "auto" | "loading">("loading");
  const [settingsIntensity, setSettingsIntensity] = useState<Intensity>("normal");
  const [settingsDuration, setSettingsDuration] = useState<SeasonDuration>("short");
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (preview || hiddenOnTv) return;
    if (tv) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- settings come from the screen's feed, not a fetch
      setSettingsDuration(tv.duration);
      if (tv.intensity && tv.intensity in INTENSITY_MULTIPLIER) setSettingsIntensity(tv.intensity as Intensity);
      setSettingsSeason(tv.mode && tv.mode !== "auto" ? (tv.mode === "off" ? null : tv.mode as Season) : "auto");
      return;
    }
    // Before signing in (the sign-in page) the settings can't be read: the date-based effect plays the
    // whole time, and doesn't count as the Hub's short burst
    fetch("/api/settings").then(r => (r.ok ? r.json() : null)).catch(() => null).then((got: Record<string, string> | null) => {
      if (!got) { setSettingsDuration("always"); setSettingsSeason("auto"); return; }
      const d = got;
      const duration: SeasonDuration = d.seasonal_duration === "always" ? "always" : "short";
      setSettingsDuration(duration);
      if (d.seasonal_intensity) setSettingsIntensity(d.seasonal_intensity as Intensity);
      // The short burst only plays once per browser session (opening the Hub), not on every page
      if (duration === "short") {
        let seen = false;
        try { seen = sessionStorage.getItem(SHOWN_KEY) === "1"; sessionStorage.setItem(SHOWN_KEY, "1"); } catch { /* storage blocked: play it */ }
        if (seen) { setSettingsSeason(null); return; }
      }
      setSettingsSeason(d.seasonal_mode && d.seasonal_mode !== "auto" ? (d.seasonal_mode === "off" ? null : d.seasonal_mode as Season) : "auto");
    });
  }, [preview, hiddenOnTv, tvDuration, tvMode, tvIntensity]); // eslint-disable-line react-hooks/exhaustive-deps -- the tv object is new each render; its values are listed

  const resolvedSeason: Season = preview
    ? previewSeason
    : settingsSeason === "loading" ? null : (settingsSeason === "auto" ? getAutoSeason() : settingsSeason);
  const duration: SeasonDuration = previewDuration ?? settingsDuration;
  const resolvedIntensity: Intensity = previewIntensity ?? settingsIntensity;
  const season = resolvedSeason;
  const intensityMultiplier = INTENSITY_MULTIPLIER[resolvedIntensity];

  useEffect(() => {
    if (!season || finished || hiddenOnTv) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // A short burst stops adding particles after a few seconds; the rest finish falling, then it's gone
    const stopAt = duration === "short" ? performance.now() + BURST_SECONDS * 1000 : Infinity;

    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf: number;
    const count = Math.round(COUNTS[season] * intensityMultiplier);
    const particles: Particle[] = [];

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener("resize", resize);

    // Seed initial particles spread across the screen
    for (let i = 0; i < count; i++) {
      const p = makeParticle(canvas, season);
      if (season === "bonfire") {
        p.y = canvas.height - Math.random() * canvas.height;
      } else {
        p.y = Math.random() * canvas.height;
      }
      particles.push(p);
    }

    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of particles) {
        p.wobble += p.wobbleSpeed;
        p.x += p.vx + Math.sin(p.wobble + p.wobbleOffset) * 0.5;
        p.y += p.vy;
        p.rotation += p.rotSpeed;

        const escaped = season === "bonfire"
          ? p.y < -30
          : p.y > canvas.height + 30;
        const stopping = performance.now() >= stopAt;
        if (escaped) {
          if (!stopping) Object.assign(p, makeParticle(canvas, season));
          else { p.opacity = 0; continue; }
        }
        // Once the burst is over, everything still on screen fades out over a couple of seconds
        if (stopping) p.opacity = Math.max(0, p.opacity - 0.008);
        if (p.opacity === 0) continue;

        ctx.save();
        ctx.globalAlpha = p.opacity;

        if (p.emoji) {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.font = `${p.size}px serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(p.emoji, 0, 0);
        } else {
          // snowflake: white circle with a soft blur
          ctx.translate(p.x, p.y);
          const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, p.size);
          grad.addColorStop(0, "rgba(255,255,255,1)");
          grad.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      if (performance.now() >= stopAt && particles.every(p => p.opacity === 0)) { setFinished(true); return; }
      raf = requestAnimationFrame(draw);
    }

    draw();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [season, intensityMultiplier, duration, finished, hiddenOnTv]);

  if (!season || finished || hiddenOnTv) return null;

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "fixed",
        top: 0, left: 0, right: 0, bottom: 0, // not inset: older TV browsers (18 Dec 2026)
        pointerEvents: "none",
        zIndex: 9999,
        opacity: 0.75,
      }}
      aria-hidden="true"
    />
  );
}
