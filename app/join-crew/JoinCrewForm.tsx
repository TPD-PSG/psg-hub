"use client";

// Replacing TeamTrack, stage 1c: the public "join our crew" form. Only what we need to decide; private
// details come later, through a private link, once someone is approved.
// Two forms from 8 Dec 2026: /join-crew (crew, paid by self-bill) and /join-freelancers (freelancers who invoice).
import { useEffect, useState } from "react";
import { LEVELS } from "@/lib/skillsCore";
import { WORKS_FOR, type WorksFor } from "@/lib/crewCore";
import type { SignupType } from "@/lib/crewSignupCore";
import { page, card, logo, kicker, title, label, input, hint, button, link, errorBox, okBox, brandFonts, NAVY, BLUE, LINE, MUTED } from "./publicStyle";

const TINT = "#eef1fb";

const MAIN = ["Stage Manager", "Production Manager", "Carpenter", "Rigger", "Electrician", "Audio Technician", "Video Technician", "Stagehand", "Driver", "Wardrobe", "Props", "Scenic Artist", "Welder / Fabricator"];

const WORDING = {
  crew: {
    title: "Join our crew",
    intro: "For crew we pay by self-billing: we work out your pay from your hours, so you don't send us invoices.",
    other: { href: "/join-freelancers", text: "Freelancer who invoices us? Use the freelancer form" },
  },
  freelancer: {
    title: "Join our freelancer list",
    intro: "For freelancers who send us an invoice for their work, on their own or through a company.",
    other: { href: "/join-crew", text: "Paid by self-bill instead? Use the crew form" },
  },
} as const;

export default function JoinCrewForm({ kind }: { kind: "crew" | "freelancer" }) {
  const words = WORDING[kind];
  const [f, setF] = useState({ name: "", email: "", phone: "", discipline: "", skills: "", workerType: kind as SignupType, worksFor: "psg" as WorksFor, company: "", basedIn: "", message: "", agree: false, website: "" });
  const [startedAt] = useState(() => Date.now());
  // Grade yourself (7 Dec 2026): the same skill list the team rates people on
  const [groups, setGroups] = useState<{ name: string; skills: { id: number; name: string }[] }[]>([]);
  const [grades, setGrades] = useState<Record<number, number>>({});
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  useEffect(() => { fetch("/api/crew-signup").then(r => r.json()).then(d => Array.isArray(d.groups) && setGroups(d.groups)).catch(() => {}); }, []);
  // The group Health and Safety Policy in force, if one is (group H&S stage 2, 10 Dec 2026): read and tick
  const [policy, setPolicy] = useState<{ number: number; publicToken: string } | null>(null);
  const [readPolicy, setReadPolicy] = useState(false);
  useEffect(() => { fetch("/api/hs-policy").then(r => (r.ok ? r.json() : null)).then(d => d?.publicToken && setPolicy({ number: d.number, publicToken: d.publicToken })).catch(() => {}); }, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(x => ({ ...x, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/crew-signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, startedAt, grades, ...(policy ? { hsPolicy: readPolicy, hsPolicyToken: policy.publicToken } : {}) }) });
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
    <main style={page} className={brandFonts}>
      <div style={card}>
        <img src="/psg-logo.png" alt="Production Solutions Group" style={logo} />
        <p style={kicker}>{kind === "crew" ? "Crew sign-up" : "Freelancer sign-up"}</p>
        <h1 style={title}>{words.title}</h1>
        {done ? <div role="status" style={okBox}>{done}</div> : (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={hint}>{words.intro} <a href={words.other.href} style={link}>{words.other.text}</a>.</p>
            <p style={hint}>Tell us who you are and what you do. We&apos;ll check your email, then someone from the team will look at your details. We don&apos;t ask for anything private here.</p>
            <label style={label}>Your name<input required style={input} value={f.name} onChange={set("name")} maxLength={80} autoComplete="name" /></label>
            <label style={label}>Email<input required type="email" style={input} value={f.email} onChange={set("email")} maxLength={200} autoComplete="email" /></label>
            <label style={label}>Mobile<input type="tel" style={input} value={f.phone} onChange={set("phone")} maxLength={30} autoComplete="tel" /></label>
            <label style={label}>What do you mainly do?
              <input required list="join-crew-main" style={input} value={f.discipline} onChange={set("discipline")} maxLength={40} placeholder="e.g. Rigger" />
              <datalist id="join-crew-main">{MAIN.map(m => <option key={m} value={m} />)}</datalist>
            </label>
            <label style={label}>Anything else you do<input style={input} value={f.skills} onChange={set("skills")} maxLength={300} placeholder="Separate with commas, e.g. Driver, Follow spot" /></label>
            {groups.length > 0 && (
              <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <legend style={{ ...label, marginBottom: 4 }}>Grade yourself</legend>
                <p style={hint}>Be honest: we check before booking you. Leave anything you don&apos;t do as No.</p>
                {/* The same grid as the skill ratings on a crew profile (8 Dec 2026): a row per skill, a dot per level */}
                <div style={{ overflowX: "auto", border: `1px solid ${LINE}` }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                    <thead>
                      <tr style={{ background: NAVY, color: "#fff" }}>
                        <th scope="col" style={{ textAlign: "left", padding: "8px 10px", fontWeight: 700 }}>Skill</th>
                        {LEVELS.map(l => <th key={l} scope="col" style={{ width: 38, padding: "8px 2px", fontWeight: 700, fontSize: 11, textAlign: "center", lineHeight: 1.15 }}>{l}</th>)}
                      </tr>
                    </thead>
                    {groups.map((g, i) => {
                      const rated = g.skills.filter(k => grades[k.id]).length;
                      const isOpen = openGroups[g.name] ?? i === 0;
                      return (
                        <tbody key={g.name}>
                          <tr style={{ borderTop: `1px solid ${LINE}`, background: TINT }}>
                            <th colSpan={LEVELS.length + 1} style={{ padding: 0 }}>
                              <button type="button" aria-expanded={isOpen} onClick={() => setOpenGroups(o => ({ ...o, [g.name]: !isOpen }))}
                                style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, width: "100%", padding: "8px 10px", fontWeight: 700 }}>
                                <span>{g.name}</span>
                                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                  <span style={{ fontSize: 12, padding: "2px 8px", background: rated ? NAVY : "#fff", color: rated ? "#fff" : MUTED, border: `1px solid ${rated ? NAVY : LINE}` }}>{rated} / {g.skills.length}</span>
                                  <span aria-hidden style={{ color: MUTED }}>{isOpen ? "▴" : "▾"}</span>
                                </span>
                              </button>
                            </th>
                          </tr>
                          {isOpen && g.skills.map(k => (
                            <tr key={k.id} style={{ borderTop: `1px solid ${LINE}` }}>
                              <td style={{ padding: "6px 8px 6px 10px", overflowWrap: "anywhere" }}>{k.name}</td>
                              {LEVELS.map((l, n) => (
                                <td key={l} style={{ textAlign: "center", padding: 0 }}>
                                  <label style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 40, cursor: "pointer" }}>
                                    <input type="radio" name={`grade-${k.id}`} checked={(grades[k.id] ?? 0) === n} aria-label={`${k.name}: ${l}`}
                                      onChange={() => setGrades(x => { const y = { ...x }; if (n) y[k.id] = n; else delete y[k.id]; return y; })}
                                      style={{ width: 20, height: 20, margin: 0, cursor: "pointer", accentColor: n ? BLUE : MUTED }} />
                                  </label>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      );
                    })}
                  </table>
                </div>
              </fieldset>
            )}
            <label style={label}>Who for?
              <select style={input} value={f.worksFor} onChange={set("worksFor")}>{(Object.keys(WORKS_FOR) as WorksFor[]).map(k => <option key={k} value={k}>{k === "psg" ? "PSG (shows, events and hires)" : k === "tws" ? "TWS (the workshop)" : "Both"}</option>)}</select>
            </label>
            {kind === "freelancer" && <label style={label}>Your company, if you invoice through one<input style={input} value={f.company} onChange={set("company")} maxLength={80} /></label>}
            <label style={label}>Where are you based?<input style={input} value={f.basedIn} onChange={set("basedIn")} maxLength={60} placeholder="Town or city" /></label>
            <label style={label}>Anything else we should know<textarea rows={3} style={input} value={f.message} onChange={set("message")} maxLength={1000} placeholder="Experience, tickets you hold, when you're usually free" /></label>
            {/* People never see this; bots fill it in */}
            <input tabIndex={-1} aria-hidden="true" autoComplete="off" value={f.website} onChange={set("website")} style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
            <label style={{ ...label, flexDirection: "row", alignItems: "flex-start", fontWeight: 400 }}>
              <input type="checkbox" checked={f.agree} onChange={set("agree")} style={{ marginTop: 3, width: 18, height: 18, accentColor: NAVY, flexShrink: 0 }} />
              <span>Production Solutions Group can keep these details to offer me work. I can ask for them to be deleted at any time.</span>
            </label>
            {policy && (
              <label style={{ ...label, flexDirection: "row", alignItems: "flex-start", fontWeight: 400 }}>
                <input type="checkbox" required checked={readPolicy} onChange={e => setReadPolicy(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18, accentColor: NAVY, flexShrink: 0 }} />
                <span>I&apos;ve read Production Solutions Group&apos;s <a href="/hs-policy" target="_blank" rel="noopener noreferrer" style={link}>Health and Safety Policy</a> (version {policy.number}) and will follow it.</span>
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
