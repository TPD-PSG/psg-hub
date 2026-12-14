"use client";

// My Profile (14 Dec 2026, roadmap quick win): your recent sign-ins (and wrong tries), the phones signed in as
// you, and "Sign out everywhere" for when a sign-in wasn't you or a phone is lost.
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { confirmDialog } from "@/components/Dialogs";

const card = "rounded-xl border p-6 mb-4";
const cardStyle = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const btn = "text-sm px-3 py-1.5 rounded border hover:bg-white/10 transition-colors text-white disabled:opacity-50";
const btnStyle = { borderColor: "rgba(255,255,255,0.2)" };

type SignIn = { id: number; at: string; kind: string; ok: boolean; why: string | null; ip: string | null; device: string | null };
type Phone = { id: number; app: string; name: string | null; platform: string | null; createdAt: string; lastUsedAt: string };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function SignInsCard() {
  const [data, setData] = useState<{ signIns: SignIn[]; phones: Phone[]; days: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  async function load() {
    const r = await fetch("/api/users/me/sign-ins").catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (!r?.ok || !j) return setError("Your sign-ins didn't load. Reload to try again.");
    setData(j);
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once from the server
  useEffect(() => { load(); }, []);

  async function endPhone(p: Phone) {
    if (!(await confirmDialog(`Sign ${p.name || "this phone"} out of the ${p.app === "tws" ? "TWS" : "PSG"} Hub app?`, { confirmLabel: "Sign it out" }))) return;
    setBusy(true);
    const r = await fetch(`/api/users/me/phones/${p.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError("That phone wasn't signed out. Try again.");
    load();
  }

  async function everywhere() {
    if (!(await confirmDialog("Sign out everywhere? Every browser and phone signed in as you is signed out, this one included. You'll sign in again with your password and two-step code.", { confirmLabel: "Sign out everywhere", danger: true }))) return;
    setBusy(true);
    const r = await fetch("/api/users/me/sign-out-everywhere", { method: "POST" }).catch(() => null);
    if (!r?.ok) { setBusy(false); return setError("That didn't work. Try again."); }
    await signOut({ callbackUrl: "/login" });
  }

  const rows = data ? (all ? data.signIns : data.signIns.slice(0, 8)) : [];
  const fails = data ? data.signIns.filter(s => !s.ok).length : 0;

  return (
    <div className={card} style={cardStyle}>
      <h2 className="text-sm font-semibold text-white mb-1">Where you&apos;re signed in</h2>
      <p className="text-sm mb-4" style={muted}>
        Your sign-ins from the last {data?.days ?? 90} days. If one wasn&apos;t you, change your password and press Sign out everywhere.
      </p>
      {error && <p role="alert" className="text-sm text-red-400 mb-3">{error}</p>}
      {!data && !error && <p className="text-sm" style={muted}>Loading…</p>}
      {data && (
        <>
          {fails > 0 && (
            <p className="text-sm mb-3 rounded px-3 py-2 border" style={{ color: "#fbbf24", borderColor: "rgba(251,191,36,0.4)", backgroundColor: "rgba(251,191,36,0.08)" }}>
              {fails} wrong {fails === 1 ? "try" : "tries"} at your password or code in this list.
            </p>
          )}
          {rows.length === 0 ? <p className="text-sm" style={muted}>No sign-ins recorded yet. They&apos;re kept from 14 December 2026.</p> : (
            <ul className="text-sm divide-y" style={{ borderColor: "var(--psg-card-border)" }}>
              {rows.map(s => (
                <li key={s.id} className="py-2 flex flex-wrap gap-x-3 gap-y-0.5 justify-between" style={{ borderColor: "var(--psg-card-border)" }}>
                  <span className="text-white">
                    {s.ok ? "Signed in" : <span style={{ color: "#f87171" }}>Not signed in: {s.why ?? "wrong details"}</span>}
                    <span style={muted}> · {s.kind === "app" ? "phone app" : "website"}{s.device ? ` · ${s.device}` : ""}{s.ip ? ` · ${s.ip}` : ""}</span>
                  </span>
                  <span style={muted}>{when(s.at)}</span>
                </li>
              ))}
            </ul>
          )}
          {data.signIns.length > 8 && (
            <button type="button" className="text-xs underline mt-2" style={muted} onClick={() => setAll(a => !a)}>{all ? "Show fewer" : `Show all ${data.signIns.length}`}</button>
          )}

          <h3 className="text-xs font-semibold uppercase tracking-wide mt-5 mb-2" style={muted}>Phones signed in</h3>
          {data.phones.length === 0 ? <p className="text-sm" style={muted}>No phones are signed in to the Hub apps as you.</p> : (
            <ul className="text-sm space-y-2">
              {data.phones.map(p => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-white">
                    {p.name || (p.platform === "ios" ? "iPhone" : p.platform === "android" ? "Android phone" : "Phone")}
                    <span style={muted}> · {p.app === "tws" ? "TWS" : "PSG"} Hub app · last used {when(p.lastUsedAt)}</span>
                  </span>
                  <button type="button" className={btn} style={btnStyle} disabled={busy} onClick={() => endPhone(p)}>Sign out</button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5">
            <button type="button" className={btn} style={{ ...btnStyle, borderColor: "rgba(248,113,113,0.5)", color: "#fca5a5" }} disabled={busy} onClick={everywhere}>Sign out everywhere</button>
          </div>
        </>
      )}
    </div>
  );
}
