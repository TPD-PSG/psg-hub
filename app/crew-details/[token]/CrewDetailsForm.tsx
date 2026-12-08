"use client";

// Replacing TeamTrack, stage 1c: an approved freelancer or crew member adds their own private details.
// Stored encrypted; only directors and named Finance people can see them (a job's PM sees medical and diet).
// 8 Dec 2026: bank details too (optional), so we can pay crew who don't send invoices. Finance checks them by phone.
// And their public liability insurance with a copy of the certificate: needed unless we already have some in date.
import { useEffect, useState } from "react";
import { page, card, logo, title, kicker, label, input, hint, button, link, errorBox, okBox, brandFonts, LINE } from "@/app/join-crew/publicStyle";

const INS = { provider: "", policyNo: "", coverType: "", expiresAt: "" };
const BANK = { accountName: "", sortCode: "", accountNumber: "", receiverType: "PERSON" };
const BLANK = { dateOfBirth: "", niNumber: "", passportNumber: "", passportNationality: "", passportExpiry: "", medical: "", diet: "", kinName: "", kinRelationship: "", kinPhone: "" };

export default function CrewDetailsForm({ token }: { token: string }) {
  const [state, setState] = useState<"loading" | "ready" | "gone" | "done">("loading");
  const [first, setFirst] = useState("");
  const [f, setF] = useState(BLANK);
  const [bank, setBank] = useState(BANK);
  const [ins, setIns] = useState(INS);
  const [cert, setCert] = useState<File | null>(null);
  const [insNeed, setInsNeed] = useState<{ needed: boolean; onFile: string | null }>({ needed: true, onFile: null });
  const [newIns, setNewIns] = useState(false);
  const setI = (k: keyof typeof INS) => (e: React.ChangeEvent<HTMLInputElement>) => setIns(x => ({ ...x, [k]: e.target.value }));
  const setB = (k: keyof typeof BANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setBank(x => ({ ...x, [k]: e.target.value }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/crew-details/${encodeURIComponent(token)}`).then(async r => {
      if (!r.ok) return setState("gone");
      const d = await r.json();
      setFirst(d.firstName ?? "");
      if (d.insurance) setInsNeed(d.insurance);
      setState("ready");
    }).catch(() => setState("gone"));
  }, [token]);

  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(x => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const askIns = insNeed.needed || newIns;
      const form = new FormData();
      form.append("json", JSON.stringify({ ...f, bank, ...(askIns ? { insurance: ins } : {}) }));
      if (askIns && cert) form.append("insuranceFile", cert);
      const r = await fetch(`/api/crew-details/${encodeURIComponent(token)}`, { method: "POST", body: form });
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
    <main style={page} className={brandFonts}>
      <div style={card}>
        <img src="/psg-logo.png" alt="Production Solutions Group" style={logo} />
        {state === "loading" && <p style={hint}>Loading…</p>}
        {state === "gone" && <div role="alert" style={errorBox}>This link has run out or has already been used. If you need to change your details, get in touch with whoever books you.</div>}
        {state === "done" && <div role="status" style={okBox}>Thank you, your details are saved.</div>}
        {state === "ready" && (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h1 style={title}>Hi {first}, your private details</h1>
            <p style={hint}>These are stored encrypted. Only a few named people at PSG can see them, and every look is logged. The PM of a job you&apos;re on sees medical and diet only, to keep you safe. Fill in what you can (your insurance is needed); this link works once.</p>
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
            <fieldset style={{ border: 0, borderTop: `1px solid ${LINE}`, padding: "14px 0 0", margin: 0, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
              <legend style={{ ...kicker, padding: "0 8px 0 0" }}>Public liability insurance</legend>
              {!insNeed.needed && !newIns ? (
                <p style={hint}>We already have yours: {insNeed.onFile}. <button type="button" onClick={() => setNewIns(true)} style={{ ...link, background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer", textDecoration: "underline" }}>Add a newer one</button></p>
              ) : (
                <>
                  <p style={hint}>We need this before we can book you. Add the details from your certificate, and a photo or PDF of it.</p>
                  <label style={label}>Who it&apos;s with<input required style={input} value={ins.provider} onChange={setI("provider")} maxLength={80} placeholder="e.g. Hiscox" /></label>
                  <label style={label}>Policy number<input required style={input} value={ins.policyNo} onChange={setI("policyNo")} maxLength={60} /></label>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <label style={{ ...label, flex: "1 1 140px" }}>Cover<input required style={input} value={ins.coverType} onChange={setI("coverType")} maxLength={60} placeholder="e.g. £5 million" /></label>
                    <label style={{ ...label, flex: "1 1 140px" }}>Runs out<input required type="date" style={input} value={ins.expiresAt} onChange={setI("expiresAt")} /></label>
                  </div>
                  <label style={label}>Your certificate (photo or PDF)
                    <input required type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic" onChange={e => setCert(e.target.files?.[0] ?? null)} style={{ ...input, padding: 8 }} />
                  </label>
                </>
              )}
            </fieldset>
            <fieldset style={{ border: 0, borderTop: `1px solid ${LINE}`, padding: "14px 0 0", margin: 0, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
              <legend style={{ ...kicker, padding: "0 8px 0 0" }}>Bank details for paying you</legend>
              <p style={hint}>The account we pay you into. Our Finance team will ring you to check them before the first payment. We&apos;ll never email or text asking you to change them.</p>
              <label style={label}>Name on the account<input style={input} value={bank.accountName} onChange={setB("accountName")} maxLength={140} autoComplete="name" /></label>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <label style={{ ...label, flex: "1 1 120px" }}>Sort code<input style={input} value={bank.sortCode} onChange={setB("sortCode")} inputMode="numeric" maxLength={8} placeholder="12-34-56" autoComplete="off" /></label>
                <label style={{ ...label, flex: "2 1 160px" }}>Account number<input style={input} value={bank.accountNumber} onChange={setB("accountNumber")} inputMode="numeric" maxLength={8} placeholder="8 numbers" autoComplete="off" /></label>
              </div>
              <label style={label}>It&apos;s
                <select style={input} value={bank.receiverType} onChange={setB("receiverType")}>
                  <option value="PERSON">My own account</option>
                  <option value="BUSINESS">My company&apos;s account</option>
                </select>
              </label>
            </fieldset>
            {error && <div role="alert" style={errorBox}>{error}</div>}
            <button disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1 }}>{busy ? "Saving…" : "Save my details"}</button>
          </form>
        )}
      </div>
    </main>
  );
}
