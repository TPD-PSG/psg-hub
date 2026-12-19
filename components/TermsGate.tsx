"use client";

// Pages that work by a link or a QR code, without the Hub around them, never wait for the terms
// (audit 1 Dec): the on-site incident form, crew offers, designer links, invites and the terms page.
const OPEN_PAGES = ["/get-app", "/report-incident/", "/crew-offer/", "/crew-booking/", "/crew-availability/", "/join-crew", "/join-freelancers", "/join-tws", "/crew-details/", "/coster/", "/designer-link/", "/interview/", "/cdm/", "/event-contract/", "/event-proposal/", "/event-info/", "/offer/", "/starter/", "/reference/", "/stay/", "/invite/", "/toolbox-talk", "/terms", "/login"];

// Shown instead of the Hub to someone who hasn't agreed to the current terms and conditions (new
// terms, or an account from before there were any). Tick to say they've read them, then agree to
// carry on, or sign out.
import { useState } from "react";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import Image from "next/image";

export default function TermsGate({ pending, children }: { pending: { version: number; title: string; body: React.ReactNode; updated: boolean } | null; children: React.ReactNode }) {
  const path = usePathname() ?? "";
  if (!pending || OPEN_PAGES.some(p => path === p || path.startsWith(p))) return <>{children}</>;
  return <AgreeScreen {...pending} />;
}

function AgreeScreen({ version, title, body, updated }: { version: number; title: string; body: React.ReactNode; updated: boolean }) {
  const [busy, setBusy] = useState(false);
  const [ticked, setTicked] = useState(false);
  const [error, setError] = useState("");
  async function agree() {
    setBusy(true); setError("");
    const r = await fetch("/api/terms/accept", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version }) }).catch(() => null);
    if (r?.ok) { window.location.reload(); return; }
    setBusy(false);
    setError((await r?.json().catch(() => null))?.error ?? "That didn't go through. Try again.");
  }
  return (
    <div className="min-h-screen flex flex-col items-center px-4 py-10" style={{ backgroundColor: "#0a193d", color: "#fff" }}>
      <div className="w-full max-w-2xl flex flex-col gap-5">
        <div className="flex justify-center"><div className="bg-white rounded px-3 py-2"><Image src="/psg-logo.png" alt="Production Solutions Group" width={80} height={52} className="object-contain" /></div></div>
        <div className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-bold m-0">{title}</h1>
          <p className="text-sm m-0" style={{ color: "rgba(255,255,255,0.65)" }}>{updated ? "The terms and conditions have changed. Please read them and agree to carry on using the Hub." : "Please read the terms and conditions and agree to carry on using the Hub."}</p>
        </div>
        <section className="rounded p-5" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.15)", maxHeight: "60vh", overflowY: "auto" }} aria-label={title} tabIndex={0}>
          {body}
        </section>
        <label className="flex gap-2 items-start justify-center text-sm" style={{ color: "rgba(255,255,255,0.85)" }}>
          <input type="checkbox" checked={ticked} onChange={e => setTicked(e.target.checked)} className="mt-0.5" />
          <span>I have read and agree to the {title.toLowerCase()}</span>
        </label>
        {error && <p className="text-sm text-red-300 m-0">{error}</p>}
        <div className="flex gap-3 flex-wrap justify-center">
          <button type="button" onClick={agree} disabled={busy || !ticked} className="px-5 py-2.5 rounded font-semibold text-sm disabled:opacity-50" style={{ backgroundColor: "#2563eb", color: "#fff" }}>{busy ? "Saving…" : "I agree"}</button>
          <button type="button" onClick={() => signOut({ callbackUrl: "/login" })} className="px-5 py-2.5 rounded font-semibold text-sm" style={{ border: "1px solid rgba(255,255,255,0.3)", color: "#fff" }}>Sign out</button>
        </div>
      </div>
    </div>
  );
}
