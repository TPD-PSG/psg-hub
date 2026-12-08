"use client";

// Replacing TeamTrack, stage 1c: the public "join our crew" form. Only what we need to decide; private
// details come later, through a private link, once someone is approved.
// Two forms from 8 Dec 2026: /join-crew (crew, paid by self-bill) and /join-freelancers (freelancers who invoice).
import { useEffect, useState } from "react";
import { LEVELS } from "@/lib/skillsCore";
import { WORKS_FOR, type WorksFor } from "@/lib/crewCore";
import type { SignupType } from "@/lib/crewSignupCore";
import { page, card, label, input, hint, button, errorBox, okBox } from "./publicStyle";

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
  useEffect(() => { fetch("/api/crew-signup").then(r => r.json()).then(d => Array.isArray(d.groups) && setGroups(d.groups)).catch(() => {}); }, []);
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
      const r = await fetch("/api/crew-signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...f, startedAt, grades }) });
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
    <main style={page}>
      <div style={card}>
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ maxHeight: 48, maxWidth: "60%", objectFit: "contain" }} />
        <h1 style={{ fontSize: 24, lineHeight: 1.2, margin: 0 }}>{words.title}</h1>
        {done ? <div role="status" style={okBox}>{done}</div> : (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={hint}>{words.intro} <a href={words.other.href} style={{ color: "inherit", textDecoration: "underline" }}>{words.other.text}</a>.</p>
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
              <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                <legend style={{ ...label, marginBottom: 4 }}>Grade yourself</legend>
                <p style={hint}>Be honest: we check before booking you. Leave anything you don&apos;t do as No.</p>
                {groups.map((g, i) => {
                  const rated = g.skills.filter(k => grades[k.id]).length;
                  return (
                    <details key={g.name} open={i === 0} style={{ border: "1px solid #d6d8dc", borderRadius: 6, padding: "8px 10px" }}>
                      <summary style={{ cursor: "pointer", fontWeight: 600 }}>{g.name}{rated ? ` (${rated}/${g.skills.length})` : ""}</summary>
                      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                        {g.skills.map(k => (
                          <label key={k.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", fontSize: 15 }}>
                            <span style={{ minWidth: 0 }}>{k.name}</span>
                            <select aria-label={`${k.name}: your grade`} style={{ ...input, width: "auto", minWidth: 130 }} value={grades[k.id] ?? 0}
                              onChange={e => { const v = Number(e.target.value); setGrades(x => { const y = { ...x }; if (v) y[k.id] = v; else delete y[k.id]; return y; }); }}>
                              {LEVELS.map((l, n) => <option key={l} value={n}>{l}</option>)}
                            </select>
                          </label>
                        ))}
                      </div>
                    </details>
                  );
                })}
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
              <input type="checkbox" checked={f.agree} onChange={set("agree")} style={{ marginTop: 3 }} />
              <span>Production Solutions Group can keep these details to offer me work. I can ask for them to be deleted at any time.</span>
            </label>
            {error && <div role="alert" style={errorBox}>{error}</div>}
            <button disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "Sending…" : "Send"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
