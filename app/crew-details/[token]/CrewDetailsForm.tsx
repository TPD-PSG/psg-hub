"use client";

// Replacing TeamTrack, stage 1c: an approved freelancer or crew member adds their own private details.
// Stored encrypted; only directors and named Finance people can see them (a job's PM sees medical and diet).
import { useEffect, useState } from "react";
import { page, card, label, input, hint, button, errorBox, okBox } from "@/app/join-crew/publicStyle";

const BLANK = { dateOfBirth: "", niNumber: "", passportNumber: "", passportNationality: "", passportExpiry: "", medical: "", diet: "", kinName: "", kinRelationship: "", kinPhone: "" };

export default function CrewDetailsForm({ token }: { token: string }) {
  const [state, setState] = useState<"loading" | "ready" | "gone" | "done">("loading");
  const [first, setFirst] = useState("");
  const [f, setF] = useState(BLANK);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/crew-details/${encodeURIComponent(token)}`).then(async r => {
      if (!r.ok) return setState("gone");
      setFirst((await r.json()).firstName ?? "");
      setState("ready");
    }).catch(() => setState("gone"));
  }, [token]);

  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/crew-details/${encodeURIComponent(token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error ?? "That didn't save. Try again.");
      else setState("done");
    } catch {
      setError("That didn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={page}>
      <div style={card}>
        <img src="/psg-logo.png" alt="Production Solutions Group" style={{ maxHeight: 48, maxWidth: "60%", objectFit: "contain" }} />
        {state === "loading" && <p style={hint}>Loading…</p>}
        {state === "gone" && <div role="alert" style={errorBox}>This link has run out or has already been used. If you need to change your details, get in touch with whoever books you.</div>}
        {state === "done" && <div role="status" style={okBox}>Thank you, your details are saved.</div>}
        {state === "ready" && (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h1 style={{ fontSize: 22, lineHeight: 1.2, margin: 0 }}>Hi {first}, your private details</h1>
            <p style={hint}>These are stored encrypted. Only a few named people at PSG can see them, and every look is logged. The PM of a job you&apos;re on sees medical and diet only, to keep you safe. Fill in what you can; this link works once.</p>
            <label style={label}>Date of birth<input type="date" style={input} value={f.dateOfBirth} onChange={set("dateOfBirth")} /></label>
            <label style={label}>National Insurance number<input style={input} value={f.niNumber} onChange={set("niNumber")} maxLength={13} placeholder="AB 12 34 56 C" /></label>
            <label style={label}>Passport number<input style={input} value={f.passportNumber} onChange={set("passportNumber")} maxLength={20} /><span style={hint}>Only needed for work abroad.</span></label>
            <label style={label}>Nationality<input style={input} value={f.passportNationality} onChange={set("passportNationality")} maxLength={40} /></label>
            <label style={label}>Passport runs out<input type="date" style={input} value={f.passportExpiry} onChange={set("passportExpiry")} /></label>
            <label style={label}>Anything medical we should know on a job<textarea rows={2} style={input} value={f.medical} onChange={set("medical")} maxLength={1000} /></label>
            <label style={label}>Diet<input style={input} value={f.diet} onChange={set("diet")} maxLength={300} placeholder="e.g. vegetarian, nut allergy" /></label>
            <label style={label}>Next of kin<input style={input} value={f.kinName} onChange={set("kinName")} maxLength={80} /></label>
            <label style={label}>Their relationship to you<input style={input} value={f.kinRelationship} onChange={set("kinRelationship")} maxLength={40} /></label>
            <label style={label}>Their phone<input type="tel" style={input} value={f.kinPhone} onChange={set("kinPhone")} maxLength={30} /></label>
            <p style={hint}>Bank details aren&apos;t asked for here: our Finance team sets those up with you separately.</p>
            {error && <div role="alert" style={errorBox}>{error}</div>}
            <button disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "Saving…" : "Save my details"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
