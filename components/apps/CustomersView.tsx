"use client";

// Customer look-up across PSG's apps (13 Dec 2026, wave 2): one search sent to every live app at once; results by
// app, with the same email or company in more than one app shown together first. Click an account for its
// contacts, bills, open items and actions, and "Sign in to help" when the customer allows it (and the person has
// the tick for it). Everything from the apps is plain text; links only to that app's own site.
import { useEffect, useRef, useState } from "react";
import { ExternalLink, LifeBuoy, Search } from "lucide-react";
import { APPS, type AppKey } from "@/lib/appsFeedCore";
import type { AccountDetail, AppLookup, CrossMatch, LookupHit } from "@/lib/appsActionsCore";
import ActionButtons from "./ActionButtons";
import { Dot, OpenLink, PageHead, Panel, SidePanel, bad, btnGhost, btnGhostStyle, btnSolid, btnSolidStyle, card, gbp, good, inputCls, inputStyle, muted, useRequestId } from "./AppsUi";

type Picked = { app: AppKey; hit: LookupHit };
const appDef = (k: AppKey) => APPS.find(a => a.key === k)!;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", year: "numeric" }) : "");

function HitRow({ app, hit, onOpen }: { app: AppKey; hit: LookupHit; onOpen: (p: Picked) => void }) {
  return (
    <li className="border-t py-2 flex flex-wrap items-baseline gap-x-3 gap-y-1" style={{ borderColor: "var(--psg-card-border)" }}>
      <button type="button" onClick={() => onOpen({ app, hit })} className="text-left text-white font-semibold underline decoration-dotted underline-offset-2" style={{ background: "none", border: 0, padding: 0, cursor: "pointer" }}>{hit.name}</button>
      <span className="text-xs" style={muted}>{hit.type}{hit.plan ? ` · ${hit.plan}` : ""}{hit.recurringPence ? ` · ${gbp(hit.recurringPence)}/month` : ""}{hit.openItems ? ` · ${hit.openItems} open` : ""}{hit.createdAt ? ` · since ${day(hit.createdAt)}` : ""}</span>
      {hit.matchedPeople?.length ? <span className="text-xs w-full" style={muted}>{hit.matchedPeople.map(p => `${p.name}${p.email ? ` <${p.email}>` : ""}${p.role ? ` (${p.role})` : ""}`).join(", ")}</span> : null}
    </li>
  );
}

function AccountPanel({ picked, onClose }: { picked: Picked; onClose: () => void }) {
  const app = appDef(picked.app);
  const [acc, setAcc] = useState<AccountDetail | null>(null);
  const [can, setCan] = useState({ manage: false, signIn: false });
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [reason, setReason] = useState("");
  const [signing, setSigning] = useState(false);
  const [signMsg, setSignMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rid = useRequestId();

  useEffect(() => {
    let live = true;
    fetch(`/api/apps/${encodeURIComponent(app.key)}/accounts/${encodeURIComponent(picked.hit.id)}`, { cache: "no-store" })
      .then(async res => {
        const json = await res.json().catch(() => null);
        if (!live) return;
        if (res.ok && json?.account) { setAcc(json.account); setCan({ manage: !!json.canManage, signIn: !!json.canSignIn }); setError(null); }
        else setError(typeof json?.error === "string" ? json.error : `Couldn't load it (${res.status})`);
      })
      .catch(() => live && setError("Couldn't load it"));
    return () => { live = false; };
  }, [app.key, picked.hit.id, reload]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (signing || !acc) return;
    // Opened straight away (a blank tab now, the link once it comes), so the browser doesn't block it
    const tab = window.open("about:blank", "_blank");
    const payload = { accountId: acc.id, reason };
    setSigning(true); setSignMsg(null);
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.key)}/support-session`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId: rid.idFor(payload) }) });
      const json = await res.json().catch(() => null);
      if (json?.ok === true && typeof json.url === "string") {
        rid.reset();
        if (tab) { tab.opener = null; tab.location.href = json.url; } else window.open(json.url, "_blank", "noopener,noreferrer");
        setSignMsg({ ok: true, text: `Opened ${app.name} in a new tab. The link works once, for 5 minutes; the visit is recorded in ${app.name}.` });
        setReason("");
      } else {
        tab?.close();
        setSignMsg({ ok: false, text: typeof json?.error === "string" ? json.error : `Couldn't sign in (${res.status})` });
      }
    } catch {
      tab?.close();
      setSignMsg({ ok: false, text: "Couldn't reach the Hub" });
    } finally { setSigning(false); }
  }

  return (
    <SidePanel title={`${picked.hit.name} · ${app.name}`} onClose={onClose}>
      {!acc && !error && <p className="text-sm m-0" style={muted}>Loading…</p>}
      {error && <p className="text-sm m-0" style={bad} role="alert">{error}</p>}
      {acc && (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={muted}>
            <span className="inline-flex items-center gap-1.5 text-white"><Dot colour={app.colour} />{app.name}</span>
            <span>{acc.type}{acc.plan ? ` · ${acc.plan}` : ""}</span>
            {acc.recurringPence ? <span>{gbp(acc.recurringPence)} / month</span> : null}
            {acc.trialEndsAt && <span>Trial ends {day(acc.trialEndsAt)}</span>}
            {acc.createdAt && <span>Since {day(acc.createdAt)}</span>}
            <OpenLink href={acc.url} label={`Open ${acc.name} in ${app.name}`} text={`Open in ${app.name}`} />
          </div>
          {acc.suspended && <p className="text-sm m-0 px-3 py-2" style={{ background: "#3A1820", color: "#FFB4A8" }}>Suspended{acc.suspendedReason ? `: ${acc.suspendedReason}` : ""}</p>}
          <section aria-label="Contacts">
            <h3 className="text-sm font-bold text-white m-0 mb-1">Contacts</h3>
            {acc.contacts.length ? <ul className="m-0 p-0 list-none text-sm space-y-0.5">{acc.contacts.map((c, i) => <li key={i} className="text-white">{c.name}{c.email ? <span style={muted}> · {c.email}</span> : null}{c.role ? <span style={muted}> · {c.role}</span> : null}</li>)}</ul> : <p className="text-sm m-0" style={muted}>None.</p>}
          </section>
          <section aria-label="Bills">
            <h3 className="text-sm font-bold text-white m-0 mb-1">Bills</h3>
            {acc.bills.length ? (
              <table className="w-full text-sm"><tbody>
                {acc.bills.map(b => (
                  <tr key={b.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-1 pr-2 text-white">{b.period}</td>
                    <td className="py-1 pr-2" style={/fail/i.test(b.status) ? bad : muted}>{b.status}</td>
                    <td className="py-1 pr-2 text-right tabular-nums text-white">{gbp(b.totalPence)}</td>
                    <td className="py-1 text-right">{b.url && <OpenLink href={b.url} label={`Open the ${b.period} bill`} />}</td>
                  </tr>
                ))}
              </tbody></table>
            ) : <p className="text-sm m-0" style={muted}>No bills.</p>}
          </section>
          <section aria-label="Open items">
            <h3 className="text-sm font-bold text-white m-0 mb-1">Open items</h3>
            {acc.items.length ? <ul className="m-0 p-0 list-none text-sm space-y-1">{acc.items.map(i => <li key={i.id} className="text-white">{i.title} <span style={muted}>· {i.status}</span> <OpenLink href={i.url} label={`Open ${i.title}`} /></li>)}</ul> : <p className="text-sm m-0" style={muted}>Nothing open.</p>}
          </section>
          {can.manage && acc.actions.length > 0 && (
            <section aria-label="Actions">
              <h3 className="text-sm font-bold text-white m-0 mb-2">Actions</h3>
              <ActionButtons appKey={app.key} appName={app.name} target={acc.id} actions={acc.actions} onDone={() => setReload(n => n + 1)} />
            </section>
          )}
          <section aria-label="Sign in to help" className="rounded-lg border p-3 space-y-2" style={{ borderColor: "var(--psg-card-border)" }}>
            <h3 className="text-sm font-bold text-white m-0 flex items-center gap-2"><LifeBuoy size={14} aria-hidden /> Sign in to help</h3>
            {!acc.supportAccess.allowed ? (
              <p className="text-xs m-0" style={muted}>The customer hasn&apos;t switched on &ldquo;Let PSG support sign in&rdquo; in {app.name}. Ask them to, if they want help in their account.</p>
            ) : !can.signIn ? (
              <p className="text-xs m-0" style={muted}>The customer allows it{acc.supportAccess.until ? ` until ${day(acc.supportAccess.until)}` : ""}, but signing in needs the tick in Admin › Users (Can sign in to customer accounts).</p>
            ) : (
              <form onSubmit={signIn} className="space-y-2">
                <p className="text-xs m-0" style={muted}>Allowed by the customer{acc.supportAccess.until ? ` until ${day(acc.supportAccess.until)}` : ""}. You&apos;ll be signed in for up to an hour, with a banner on every page; every page you see is recorded in {app.name}.</p>
                <label htmlFor="ss-reason" className="block text-xs font-medium" style={muted}>Why are you signing in?</label>
                <input id="ss-reason" required maxLength={300} className={inputCls} style={inputStyle} value={reason} onChange={e => setReason(e.target.value)} disabled={signing} placeholder="e.g. Help desk ticket 1042: can't export the call sheet" />
                <button type="submit" disabled={signing || !reason.trim()} className={btnSolid} style={{ ...btnSolidStyle, cursor: signing ? "wait" : "pointer" }}>{signing ? "Asking…" : <>Sign in to help <ExternalLink size={13} aria-hidden /></>}</button>
              </form>
            )}
            {signMsg && <p className="text-xs m-0" style={signMsg.ok ? good : bad} role={signMsg.ok ? "status" : "alert"}>{signMsg.text}</p>}
          </section>
        </>
      )}
    </SidePanel>
  );
}

export default function CustomersView() {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<{ q: string; results: AppLookup[]; together: CrossMatch[] } | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const seq = useRef(0);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const text = q.trim();
    if (text.length < 2) { setError("Type at least 2 characters"); return; }
    const n = ++seq.current;
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/apps/lookup?q=${encodeURIComponent(text)}`, { cache: "no-store" });
      const json = await r.json().catch(() => null);
      if (n !== seq.current) return;
      if (r.ok && Array.isArray(json?.results)) setRes(json);
      else setError(typeof json?.error === "string" ? json.error : `Couldn't search (${r.status})`);
    } catch { if (n === seq.current) setError("Couldn't search"); }
    finally { if (n === seq.current) setBusy(false); }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 w-full">
      <PageHead title="Customers" sub="Find a customer in every app at once, by company, contact name or email." />
      <form onSubmit={search} role="search" className="flex gap-2 max-w-xl">
        <label htmlFor="apps-q" className="sr-only">Search customers</label>
        <input id="apps-q" type="search" className={inputCls} style={inputStyle} value={q} onChange={e => setQ(e.target.value)} placeholder="Company, contact name or email" maxLength={100} autoComplete="off" />
        <button type="submit" disabled={busy} className={btnGhost} style={{ ...btnGhostStyle, cursor: busy ? "wait" : "pointer" }}><Search size={14} aria-hidden /> {busy ? "Searching…" : "Search"}</button>
      </form>
      {error && <p className="text-sm m-0" style={bad} role="alert">{error}</p>}
      {res && (
        <>
          {res.together.length > 0 && (
            <Panel title="In more than one app" note="The same email or company found in several apps.">
              <ul className="m-0 p-0 list-none space-y-3">
                {res.together.map((g, i) => (
                  <li key={i}>
                    <div className="text-sm text-white font-semibold">{g.label} <span className="text-xs font-normal" style={muted}>({g.by === "email" ? "same email" : "same company"})</span></div>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {g.hits.map(h => (
                        <button key={`${h.app}:${h.hit.id}`} type="button" onClick={() => setPicked({ app: h.app, hit: h.hit })} className={btnGhost} style={{ ...btnGhostStyle, cursor: "pointer" }}>
                          <Dot colour={h.colour} />{h.appName}: {h.hit.name}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {res.results.map(r => (
              <section key={r.key} className="rounded-xl border px-4 py-3" style={{ ...card, borderTop: `4px solid ${r.colour}` }} aria-label={r.name}>
                <h2 className="text-base font-bold text-white m-0 mb-1 flex items-center gap-2"><Dot colour={r.colour} />{r.name} {r.ok && <span className="text-xs font-normal" style={muted}>{r.hits.length} found</span>}</h2>
                {!r.ok ? <p className="text-xs m-0" style={muted}>{r.reason}</p>
                  : r.hits.length ? <ul className="m-0 p-0 list-none">{r.hits.map(h => <HitRow key={h.id} app={r.key} hit={h} onOpen={setPicked} />)}</ul>
                  : <p className="text-sm m-0" style={muted}>Nobody matching &ldquo;{res.q}&rdquo;.</p>}
              </section>
            ))}
          </div>
        </>
      )}
      {picked && <AccountPanel picked={picked} onClose={() => setPicked(null)} />}
    </div>
  );
}
