"use client";

// The Friday offers email (rentals website stage 5, 11 Dec 2026): drafted on Thursday with this week's
// offers, kit each client hired before, popular and new kit. Anyone in Rentals can change the subject
// and the opening lines and send themselves a test; a named approver approves it, and it goes out on
// Friday at 11:30 from rentals@. Afterwards: opens, clicks, and quotes that came from it.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { SpaceTheme } from "@/lib/spaces";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { RentalsHeader, api } from "@/components/rentals/shared";
import { gbp } from "@/components/rentals/format";
import { card, h2, muted, btnSolid, btnLine, input, label as lbl } from "@/lib/twsUi";

type Results = { sent: number; failed: number; opened: number; clicked: number; quotes: { id: number; number: string; title: string; status: string; net: number }[]; quoteValue: number; booked: number; bookedValue: number };
type Email = { id: number; sendAt: string; subject: string; intro: string; status: string; approvedAt: string | null; approvedBy: string | null; startedAt: string | null; sentAt: string | null; recipients: number; lastError: string | null; updatedAt: string; results: Results | null };
type Data = { emails: Email[]; settings: { approverIds: number[]; autoDraft: boolean }; approvers: number[]; canApprove: boolean; recipients: number; fromClients: number; people: { id: number; name: string; admin: boolean }[] };

const when = (s: string) => new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const LABEL: Record<string, string> = { draft: "Draft", approved: "Approved: goes out at its time", sending: "Sending", sent: "Sent", cancelled: "Cancelled" };
/** The email as it stands, drawn in a sealed frame (the Hub's pages can't be framed by address). */
function Preview({ id, version, as }: { id: number; version: string; as: string }) {
  const [html, setHtml] = useState<{ for: string; html: string } | null>(null);
  const want = `${id}|${version}|${as}`;
  useEffect(() => {
    const t = setTimeout(() => {
      fetch(`/api/rentals/emails/${id}/preview${as ? `?as=${encodeURIComponent(as)}` : ""}`).then(r => (r.ok ? r.text() : "<p>The preview didn't load.</p>")).then(h => setHtml({ for: want, html: h }));
    }, as ? 500 : 0);
    return () => clearTimeout(t);
  }, [id, as, want]);
  if (!html) return <p className="text-sm" style={muted}>Loading the preview…</p>;
  return <iframe title="Preview of the Friday email" srcDoc={html.html} sandbox="allow-popups allow-popups-to-escape-sandbox" style={{ width: "100%", height: 720, border: "1px solid var(--tws-line)", background: "#fff", opacity: html.for === want ? 1 : 0.6 }} />;
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "–");

export default function FridayEmail({ space, want }: { space: SpaceTheme; want: number | null }) {
  const S = `/api/spaces/${space.slug}/rentals/emails`;
  const [data, setData] = useState<Data | null>(null);
  const [openId, setOpenId] = useState<number | null>(want);
  const [edit, setEdit] = useState<{ key: string; subject: string; intro: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [as, setAs] = useState("");
  const [approvers, setApprovers] = useState<{ ids: number[]; autoDraft: boolean } | null>(null);

  const loaded = useCallback((d: Data | null) => { if (d) { setData(d); setApprovers({ ids: d.settings.approverIds, autoDraft: d.settings.autoDraft }); } return d; }, []);
  const reload = useCallback(async () => loaded(await api<Data>(S)), [S, loaded]);
  useEffect(() => { api<Data>(S).then(loaded); }, [S, loaded]);

  const email = data?.emails.find(e => e.id === openId) ?? (openId == null ? data?.emails.find(e => ["draft", "approved", "sending"].includes(e.status)) : undefined) ?? null;
  const key = email ? `${email.id}:${email.updatedAt}` : "";
  const form = email ? (edit && edit.key === key ? edit : { key, subject: email.subject, intro: email.intro }) : null;
  const dirty = !!(email && form && (form.subject !== email.subject || form.intro !== email.intro));
  const editable = email?.status === "draft";

  async function act<T>(url: string, method: string, body?: unknown) {
    setBusy(true);
    const r = await api<T>(url, method, body);
    setBusy(false);
    if (r) { setEdit(null); await reload(); }
    return r;
  }
  const save = (extra: Record<string, unknown> = {}) => act<{ email: Email }>(`/api/rentals/emails/${email!.id}`, "PATCH", { ...(dirty ? { subject: form!.subject, intro: form!.intro } : {}), ...extra });
  async function draft() {
    const r = await act<{ email: Email; existed: boolean }>(S, "POST");
    if (r) { setOpenId(r.email.id); if (r.existed) await alertDialog("This Friday's email is already drafted: here it is."); }
  }
  async function test() {
    if (!email) return;
    if (dirty && !(await save())) return;
    setBusy(true);
    const r = await api<{ sentTo: string }>(`/api/rentals/emails/${email.id}/test`, "POST", { to: testTo || undefined });
    setBusy(false);
    if (r) await alertDialog(`Test sent to ${r.sentTo}. Its links go straight to the website and nothing is counted.`);
  }
  async function approve() {
    if (!email || !data) return;
    if (!(await confirmDialog(`Approve it to go to ${data.recipients} ${data.recipients === 1 ? "person" : "people"} on ${when(email.sendAt)}${new Date(email.sendAt) < new Date() ? " (that's now: it starts within a minute)" : ""}? The offers and kit in it are as they stand when it goes.`, { confirmLabel: "Approve" }))) return;
    await save({ status: "approved" });
  }

  return (
    <>
      <RentalsHeader space={space} title="Friday email" line="The Friday offers email: drafted on Thursday, approved by a named approver, sent Friday at 11:30 from rentals@ to clients who hired in the last year and people who asked for it on the website.">
        <button type="button" disabled={busy} style={btnSolid} onClick={draft}>Draft this Friday&apos;s email</button>
      </RentalsHeader>
      <div className="px-4 sm:px-10 pt-6 pb-10 grid gap-6 xl:grid-cols-5 items-start">
        <section style={card} className="xl:col-span-2 flex flex-col gap-3 min-w-0" aria-label="Emails">
          <h2 style={h2}>Emails</h2>
          {data && <p className="text-sm" style={muted}>It would go to <b>{data.recipients}</b> {data.recipients === 1 ? "person" : "people"} now ({data.fromClients} who hired in the last year, {data.recipients - data.fromClients} website sign-up{data.recipients - data.fromClients === 1 ? "" : "s"}), less anyone who unsubscribes.</p>}
          {!data ? <p className="text-sm" style={muted}>Loading…</p> : !data.emails.length && <p className="text-sm" style={muted}>None yet. The first is drafted on Thursday, or draft it now.</p>}
          <ul className="flex flex-col">
            {data?.emails.map(e => (
              <li key={e.id}><button type="button" onClick={() => { setOpenId(e.id); setEdit(null); }} className="w-full text-left py-3 flex flex-col gap-1" style={{ borderBottom: "1px solid var(--tws-line)", background: email?.id === e.id ? "var(--tws-accent-light)" : undefined }}>
                <span className="flex justify-between gap-2"><span className="font-semibold">{when(e.sendAt)}</span><span className="text-[11px] font-bold px-2 py-0.5" style={e.status === "sent" || e.status === "approved" ? { background: "var(--tws-good-bg, #dcfce7)", color: "var(--tws-good-ink, #166534)" } : { background: "var(--tws-warn-bg)", color: "var(--tws-warn-ink)" }}>{LABEL[e.status] ?? e.status}</span></span>
                <span className="text-xs" style={muted}>{e.subject}{e.results ? ` · ${e.results.sent} sent · ${e.results.quotes.length} quote${e.results.quotes.length === 1 ? "" : "s"}` : ""}</span>
              </button></li>
            ))}
          </ul>

          {approvers && data && (
            <details className="mt-2" style={{ borderTop: "1px solid var(--tws-line)", paddingTop: 12 }} open={!data.settings.approverIds.length}>
              <summary className="text-sm font-semibold cursor-pointer">Who approves it</summary>
              <p className="text-xs mt-2" style={muted}>{data.settings.approverIds.length ? "Only these people can approve the Friday email. Anyone in Rentals can change it and send a test." : "No approvers picked yet, so Hub admins can approve it. Pick the rentals manager and directors."}</p>
              <div className="flex flex-col gap-1 mt-2">
                {data.people.map(p => <label key={p.id} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={approvers.ids.includes(p.id)} onChange={e => setApprovers({ ...approvers, ids: e.target.checked ? [...approvers.ids, p.id] : approvers.ids.filter(x => x !== p.id) })} />{p.name}{p.admin ? <span style={muted}> (admin)</span> : null}</label>)}
              </div>
              <label className="flex gap-2 items-center text-sm mt-2"><input type="checkbox" checked={approvers.autoDraft} onChange={e => setApprovers({ ...approvers, autoDraft: e.target.checked })} /> Draft it every Thursday</label>
              <button type="button" disabled={busy || !approvers.ids.length} style={{ ...btnLine, marginTop: 8 }} onClick={async () => { if (await act(`${S}/settings`, "PUT", { approverIds: approvers.ids, autoDraft: approvers.autoDraft })) await alertDialog("Saved."); }}>Save</button>
            </details>
          )}
        </section>

        {email && form && data ? (
          <section style={{ ...card, borderTop: "6px solid var(--tws-accent)" }} className="xl:col-span-3 flex flex-col gap-4 min-w-0" aria-label="Email">
            <div className="flex justify-between gap-3 flex-wrap items-start">
              <h2 style={h2}>Friday email · {when(email.sendAt)}</h2>
              <span className="text-[11px] font-bold px-2 py-1" style={{ background: "var(--tws-tint)" }}>{LABEL[email.status] ?? email.status}</span>
            </div>
            {email.status === "approved" && <p className="text-sm">Approved by {email.approvedBy ?? "an approver"}{email.approvedAt ? ` on ${when(email.approvedAt)}` : ""}. It goes out at {when(email.sendAt)}.</p>}
            {email.lastError && email.status !== "draft" && <p className="text-sm" style={{ color: "var(--tws-bad-ink)" }}>Last problem: {email.lastError}</p>}

            {email.results && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Results">
                {[["Sent", `${email.results.sent} of ${email.recipients}`], ["Opened", `${email.results.opened} (${pct(email.results.opened, email.results.sent)})`], ["Clicked", `${email.results.clicked} (${pct(email.results.clicked, email.results.sent)})`], ["Quotes from it", `${email.results.quotes.length} · ${gbp(email.results.quoteValue)}`]].map(([k, v]) => (
                  <div key={k} className="p-3" style={{ background: "var(--tws-tint)" }}><div className="text-xs" style={muted}>{k}</div><div className="font-bold">{v}</div></div>
                ))}
                {email.results.booked > 0 && <p className="text-sm col-span-full">Booked so far: {email.results.booked} hire{email.results.booked === 1 ? "" : "s"}, {gbp(email.results.bookedValue)} ex VAT.</p>}
                {email.results.failed > 0 && <p className="text-sm col-span-full" style={{ color: "var(--tws-warn-ink)" }}>{email.results.failed} didn&apos;t send (unsubscribed, or a bad address).</p>}
                {!!email.results.quotes.length && <ul className="col-span-full text-sm flex flex-col gap-1">{email.results.quotes.map(q => <li key={q.id}><Link href={`/spaces/${space.slug}/hires?hire=${q.id}`} style={{ color: "var(--tws-accent-ink)" }}>{q.number} · {q.title}</Link> <span style={muted}>· {q.status} · {gbp(q.net)} ex VAT</span></li>)}</ul>}
                <p className="text-xs col-span-full" style={muted}>Opens count when pictures load, so the real figure is higher. A quote counts when it&apos;s sent from the website after clicking a link in the email.</p>
              </div>
            )}

            <div><label style={lbl} htmlFor="fe-subject">Subject</label><input id="fe-subject" style={input} maxLength={150} disabled={!editable} value={form.subject} onChange={e => setEdit({ ...form, subject: e.target.value })} /></div>
            <div><label style={lbl} htmlFor="fe-intro">Opening lines</label><textarea id="fe-intro" style={input} rows={4} maxLength={4000} disabled={!editable} value={form.intro} onChange={e => setEdit({ ...form, intro: e.target.value })} />
              <p className="text-xs mt-1" style={muted}>Below this come this week&apos;s offers (from Weekly offers: approve the offer first), kit each person hired before that&apos;s free over the next 4 weeks, vans already going somewhere (from Night Run), what&apos;s popular and what&apos;s new. They&apos;re filled in as they stand when it goes.</p></div>

            {email.status === "draft" && (
              <div className="flex gap-2 flex-wrap items-center">
                <button type="button" disabled={busy || !dirty} style={btnLine} onClick={() => save()}>Save</button>
                {data.canApprove ? <button type="button" disabled={busy} style={btnSolid} onClick={approve}>Approve to send {when(email.sendAt)}</button>
                  : <span className="text-sm" style={muted}>Only the approvers can approve it.</span>}
                <button type="button" disabled={busy} className="text-sm font-semibold ml-auto" style={{ color: "var(--tws-bad-ink)" }} onClick={async () => { if (await confirmDialog("Delete this draft?", { confirmLabel: "Delete" }) && await act(`/api/rentals/emails/${email.id}`, "DELETE")) setOpenId(null); }}>Delete</button>
              </div>
            )}
            {email.status === "approved" && (
              <div className="flex gap-2 flex-wrap">
                <button type="button" disabled={busy} style={btnLine} onClick={() => save({ status: "draft" })}>Back to draft</button>
                <button type="button" disabled={busy} style={btnLine} onClick={async () => { if (await confirmDialog("Cancel this week's email? It won't go out.", { confirmLabel: "Cancel it" })) await save({ status: "cancelled" }); }}>Cancel it</button>
              </div>
            )}

            {["draft", "approved"].includes(email.status) && (
              <div className="flex gap-2 items-end flex-wrap p-3" style={{ background: "var(--tws-tint)" }}>
                <div className="flex-1 min-w-[220px]"><label style={lbl} htmlFor="fe-test">Send a test to (blank: you)</label><input id="fe-test" type="email" style={input} value={testTo} onChange={e => setTestTo(e.target.value)} /></div>
                <button type="button" disabled={busy} style={btnLine} onClick={test}>Send a test</button>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <div className="flex gap-2 items-end flex-wrap">
                <h3 className="font-bold text-sm flex-1">Preview{dirty ? " (as saved)" : ""}</h3>
                <div><label style={lbl} htmlFor="fe-as">Preview as (a recipient&apos;s email)</label><input id="fe-as" type="email" style={{ ...input, width: 260 }} placeholder="blank: someone new" value={as} onChange={e => setAs(e.target.value)} /></div>
              </div>
              <Preview id={email.id} version={key} as={as.trim()} />
            </div>
          </section>
        ) : (
          <section style={card} className="xl:col-span-3"><p className="text-sm" style={muted}>Pick an email, or draft this Friday&apos;s.</p></section>
        )}
      </div>
    </>
  );
}
