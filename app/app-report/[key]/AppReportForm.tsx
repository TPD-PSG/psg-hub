"use client";

// Apps development stage 5 (15 Dec 2026): the form behind /app-report/<app>. A problem or an idea; email optional
// (only so we can reply). The hidden "website" box catches robots.
import { useState } from "react";

type App = { key: string; name: string; iconUrl: string | null; initials: string; colour: string | null };
const box = "w-full rounded-lg px-3 py-2.5 text-[15px] text-[#0a193d] bg-white border border-[#C9D2F0] focus:outline-none focus:ring-2 focus:ring-[#3B5BDB]";

export default function AppReportForm({ app, page }: { app: App; page: string }) {
  const [kind, setKind] = useState<"bug" | "idea">("bug");
  const [f, setF] = useState({ body: "", name: "", email: "", website: "", urgent: false });
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending"); setError(null);
    try {
      const res = await fetch(`/api/app-report/${app.key}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, kind, page }) });
      const j = await res.json().catch(() => null);
      if (!res.ok) throw new Error(j?.error ?? "That didn't send. Please try again.");
      setState("sent");
    } catch (err) { setError(err instanceof Error ? err.message : "That didn't send."); setState("idle"); }
  }
  return (
    <main className="min-h-screen flex items-start justify-center px-4 py-10" style={{ background: "#F4F6FC", color: "#0a193d" }}>
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-sm border border-[#E1E6F5] p-6 sm:p-8">
        <header className="flex items-center gap-3 mb-5">
          {app.iconUrl
            // eslint-disable-next-line @next/next/no-img-element -- the app's own icon from /public
            ? <img src={app.iconUrl} alt="" width={48} height={48} className="rounded-xl" />
            : <span aria-hidden className="w-12 h-12 rounded-xl flex items-center justify-center font-extrabold text-white" style={{ background: app.colour ?? "#22307A" }}>{app.initials}</span>}
          <div>
            <h1 className="text-xl font-bold m-0">{app.name}</h1>
            <p className="text-sm m-0 text-[#4A5480]">Report a problem or share an idea</p>
          </div>
        </header>
        {state === "sent" ? (
          <div role="status" className="space-y-2">
            <p className="text-lg font-semibold m-0">Thank you, that&rsquo;s with the {app.name} team.</p>
            <p className="text-[15px] m-0 text-[#4A5480]">{f.email ? "We'll email you if we need anything more." : "You didn't leave an email, so we can't reply, but we'll read it."}</p>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <fieldset className="grid grid-cols-2 gap-2 m-0 p-0 border-0">
              <legend className="sr-only">What is it?</legend>
              {([["bug", "Something's wrong"], ["idea", "An idea"]] as const).map(([k, label]) => (
                <label key={k} className={`text-center rounded-lg border px-3 py-2.5 text-[15px] font-semibold cursor-pointer ${kind === k ? "bg-[#0a193d] text-white border-[#0a193d]" : "bg-white border-[#C9D2F0]"}`}>
                  <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{label}
                </label>
              ))}
            </fieldset>
            <label className="block">
              <span className="text-[15px] font-semibold">{kind === "bug" ? "What went wrong?" : "What's your idea?"}</span>
              <textarea required rows={6} maxLength={5000} value={f.body} onChange={e => setF(x => ({ ...x, body: e.target.value }))} className={`${box} mt-1`}
                placeholder={kind === "bug" ? "What were you doing, what happened, and what did you expect?" : "Tell us what would make it better."} />
            </label>
            {kind === "bug" && (
              <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={f.urgent} onChange={e => setF(x => ({ ...x, urgent: e.target.checked }))} className="w-4 h-4" /> It&rsquo;s stopping me using {app.name}</label>
            )}
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block"><span className="text-[15px] font-semibold">Your name</span> <span className="text-sm text-[#4A5480]">optional</span>
                <input value={f.name} maxLength={120} onChange={e => setF(x => ({ ...x, name: e.target.value }))} className={`${box} mt-1`} autoComplete="name" /></label>
              <label className="block"><span className="text-[15px] font-semibold">Email</span> <span className="text-sm text-[#4A5480]">so we can reply</span>
                <input type="email" value={f.email} maxLength={160} onChange={e => setF(x => ({ ...x, email: e.target.value }))} className={`${box} mt-1`} autoComplete="email" /></label>
            </div>
            <label aria-hidden className="absolute -left-[9999px] w-px h-px overflow-hidden">Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={e => setF(x => ({ ...x, website: e.target.value }))} /></label>
            {error && <p role="alert" className="text-[15px] m-0 text-[#B3261E]">{error}</p>}
            <button type="submit" disabled={state === "sending"} className="w-full rounded-lg py-3 text-[15px] font-bold text-white bg-[#3B5BDB] disabled:opacity-60">{state === "sending" ? "Sending…" : "Send"}</button>
            <p className="text-xs m-0 text-[#4A5480]">Sent to Production Solutions Group, who look after {app.name}. We only use your details to deal with this.</p>
          </form>
        )}
      </div>
    </main>
  );
}
