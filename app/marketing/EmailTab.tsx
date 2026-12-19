"use client";
// Marketing › Email, Google & reviews (stage 3a, 6 Dec 2026): newsletters and the people who get them.
// Contacts come from the website sign-up (confirmed by email), from being added here with how and when
// they agreed, or from existing client contacts (soft opt-in). A newsletter is written here, approved by
// the brand's approver, then sent 30 at a time by the live server; every email has an unsubscribe link.
// Google Business Profile posts and review replies (stage 3b) are in ReviewsPanel; review requests (3c) in ReviewRequestsPanel.
import { useCallback, useEffect, useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { CONSENT_SOURCES, consentLabel } from "@/lib/marketingEmailCore";
import { card, inp, inpStyle, muted } from "./marketingTypes";
import ReviewsPanel from "./ReviewsPanel";
import ReviewRequestsPanel from "./ReviewRequestsPanel";
import AppsNewsletterPanel from "./AppsNewsletterPanel";

type Brand = { id: number; name: string; color: string | null; listSize: number; approves: boolean };
type Newsletter = { id: number; brandId: number; subject: string; body: string; status: string; approvedAt: string | null; sentAt: string | null; recipients: number; sentCount: number; failedCount: number; lastError: string | null; createdAt: string; brand: { id: number; name: string; color: string | null } };
type Contact = { id: number; email: string; name: string | null; organisation: string | null; brandIds: number[]; consentSource: string; consentNote: string | null; consentAt: string | null; confirmedAt: string | null; unsubscribedAt: string | null; createdAt: string; state: "subscribed" | "waiting" | "unsubscribed" };
type People = { contacts: Contact[]; counts: Record<number, number>; brands: { id: number; name: string }[]; clients: { id: number; name: string; withEmail: number }[]; waiting: number; unsubscribed: number };

const send = (url: string, method: string, body?: unknown) => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const STATUS: Record<string, { label: string; color: string }> = {
  draft: { label: "Draft", color: "var(--psg-muted)" },
  approved: { label: "Approved: going out within 5 minutes", color: "#60a5fa" },
  sending: { label: "Sending", color: "#f59e0b" },
  sent: { label: "Sent", color: "#10b981" },
  cancelled: { label: "Cancelled", color: "#ef4444" },
};
const btn = "px-3 py-1.5 text-white font-medium disabled:opacity-50";
const blue = { backgroundColor: "var(--psg-blue)" };

export default function EmailTab() {
  const [brands, setBrands] = useState<Brand[] | null>(null);
  const [admin, setAdmin] = useState(false);
  const [letters, setLetters] = useState<Newsletter[]>([]);
  const [people, setPeople] = useState<People | null>(null);
  const [filter, setFilter] = useState({ status: "subscribed", brandId: "", q: "" });
  const [editing, setEditing] = useState<{ id?: number; brandId: string; subject: string; body: string } | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [adding, setAdding] = useState<{ email: string; name: string; organisation: string; brandIds: number[]; consentNote: string } | null>(null);
  const [importing, setImporting] = useState<{ brandId: string; clientIds: number[] } | null>(null);
  const [snippetBrand, setSnippetBrand] = useState("");
  const [busy, setBusy] = useState(false);

  const loadLetters = useCallback(async () => {
    const r = await fetch("/api/marketing/newsletters");
    if (r.ok) { const x = await r.json(); setBrands(x.brands); setLetters(x.newsletters); setAdmin(x.admin); }
  }, []);
  const loadPeople = useCallback(async () => {
    const sp = new URLSearchParams({ status: filter.status, ...(filter.brandId ? { brandId: filter.brandId } : {}), ...(filter.q ? { q: filter.q } : {}) });
    const r = await fetch(`/api/marketing/contacts?${sp}`);
    if (r.ok) setPeople(await r.json());
  }, [filter]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads from the server on open
  useEffect(() => { loadLetters(); }, [loadLetters]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reloads when the filter changes
  useEffect(() => { loadPeople(); }, [loadPeople]);

  async function call(p: Promise<Response>, fail: string): Promise<Record<string, unknown> | null> {
    setBusy(true);
    const r = await p;
    setBusy(false);
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { await alertDialog(x.error ?? fail); return null; }
    await Promise.all([loadLetters(), loadPeople()]);
    return x;
  }

  async function saveLetter(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const body = { brandId: Number(editing.brandId), subject: editing.subject, body: editing.body };
    if (await call(send(editing.id ? `/api/marketing/newsletters/${editing.id}` : "/api/marketing/newsletters", editing.id ? "PUT" : "POST", body), "Couldn't save the newsletter")) setEditing(null);
  }
  async function showPreview(n: Newsletter) {
    const r = await fetch(`/api/marketing/newsletters/${n.id}`);
    if (r.ok) { const x = await r.json(); setPreview({ subject: x.subject, html: x.html }); }
  }
  async function act(n: Newsletter, action: "approve" | "cancel" | "test") {
    const size = brands?.find(b => b.id === n.brandId)?.listSize ?? 0;
    if (action === "approve" && !(await confirmDialog(`Approve "${n.subject}"? It goes to ${size} ${size === 1 ? "person" : "people"} on the ${n.brand.name} list, starting within 5 minutes.`))) return;
    if (action === "cancel" && !(await confirmDialog(`Stop "${n.subject}"? Anyone not sent it yet won't get it.`))) return;
    const x = await call(send(`/api/marketing/newsletters/${n.id}`, "PATCH", { action }), "Couldn't do that");
    if (x && action === "test") await alertDialog(`Test sent to ${x.to}.`);
  }
  async function delLetter(n: Newsletter) {
    if (!(await confirmDialog(`Delete the draft "${n.subject}"?`))) return;
    await call(send(`/api/marketing/newsletters/${n.id}`, "DELETE"), "Couldn't delete it");
  }

  async function addContact(e: React.FormEvent) {
    e.preventDefault();
    if (adding && (await call(send("/api/marketing/contacts", "POST", adding), "Couldn't add them"))) setAdding(null);
  }
  async function unsubscribe(c: Contact) {
    if (!(await confirmDialog(`Unsubscribe ${c.email} from every brand's emails? Only they can sign up again.`))) return;
    await call(send(`/api/marketing/contacts/${c.id}`, "PATCH", { action: "unsubscribe" }), "Couldn't unsubscribe them");
  }
  async function erase(c: Contact) {
    if (!(await confirmDialog(`Erase ${c.email} for good (their right to be forgotten)? Their name and address are removed and can't be brought back; only a one-way fingerprint stays, so an import never adds them again.`))) return;
    await call(send(`/api/marketing/contacts/${c.id}`, "DELETE"), "Couldn't erase them");
  }
  async function runImport(all: boolean) {
    if (!importing) return;
    const brand = people?.brands.find(b => String(b.id) === importing.brandId)?.name ?? "the brand";
    const ask = all ? `Add every client contact with an email address to the ${brand} list (soft opt-in)? Anyone who has unsubscribed is left off.` : `Add the contacts of ${importing.clientIds.length} client${importing.clientIds.length === 1 ? "" : "s"} to the ${brand} list (soft opt-in)?`;
    if (!(await confirmDialog(ask))) return;
    const x = await call(send("/api/marketing/contacts/import", "POST", { brandId: Number(importing.brandId), clientIds: all ? "all" : importing.clientIds }), "Couldn't add them");
    if (x) { setImporting(null); await alertDialog(`Added ${x.added}. Already on the list: ${x.already}. Left off as they unsubscribed: ${x.unsubscribed}.${x.bad ? ` Bad addresses skipped: ${x.bad}.` : ""}`); }
  }

  if (!brands) return <p className="text-sm" style={muted}>Loading…</p>;
  const hub = typeof window === "undefined" ? "" : window.location.origin;
  const snippet = (id: string) => `<form method="post" action="${hub}/api/marketing/newsletter/signup">
  <input type="hidden" name="brand" value="${id}">
  <input type="hidden" name="startedAt" value="" id="nl-started">
  <div style="position:absolute;left:-9999px" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div>
  <label>Name <input name="name" autocomplete="name"></label>
  <label>Email <input name="email" type="email" required autocomplete="email"></label>
  <button>Sign up</button>
  <p><small>We'll email you to confirm. Unsubscribe any time. Privacy: privacy@production-solutions.group</small></p>
</form>
<script>document.getElementById("nl-started").value = Date.now();</script>`;

  return (
    <div className="space-y-8 text-sm">
      {/* ── PSG Apps newsletter (mailing list stage 6) ── */}
      <AppsNewsletterPanel />

      {/* ── Newsletters ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Newsletters</h2>
            <p style={muted}>Written here, approved by the brand&apos;s approver, then sent from the Hub&apos;s Microsoft 365 mail, 30 every 5 minutes.</p>
          </div>
          <button onClick={() => setEditing(editing ? null : { brandId: brands.length === 1 ? String(brands[0].id) : "", subject: "", body: "" })} className={btn} style={blue}>{editing ? "Close" : "+ New newsletter"}</button>
        </div>

        <div className="flex flex-wrap gap-3">
          {brands.map(b => (
            <div key={b.id} className="border px-3 py-2" style={{ ...card, borderLeft: `3px solid ${b.color ?? "#60a5fa"}` }}>
              <span className="text-white font-medium">{b.name}</span> <span style={muted}>· {b.listSize} on the list</span>
            </div>
          ))}
        </div>

        {editing && (
          <form onSubmit={saveLetter} className="border p-4 space-y-3" style={card}>
            <div className="grid md:grid-cols-3 gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
                <select className={inp} style={inpStyle} value={editing.brandId} onChange={e => setEditing({ ...editing, brandId: e.target.value })} required disabled={!!editing.id}>
                  <option value="">—</option>
                  {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select></label>
              <label className="block md:col-span-2"><span className="block text-xs mb-1" style={muted}>Subject line</span><input className={inp} style={inpStyle} value={editing.subject} onChange={e => setEditing({ ...editing, subject: e.target.value })} maxLength={150} required /></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>The newsletter. A blank line between paragraphs; &quot;## &quot; starts a heading, &quot;- &quot; a list, **two stars** for bold, [words](https://link) for a link.</span>
              <textarea rows={14} className={inp} style={inpStyle} value={editing.body} onChange={e => setEditing({ ...editing, body: e.target.value })} required /></label>
            <p className="text-xs" style={muted}>The footer is added for you: why they get it, the unsubscribe link, and PSG&apos;s privacy contact and ICO number.{editing.id ? " Saving an approved newsletter sends it back for approval." : ""}</p>
            <button disabled={busy} className={btn} style={blue}>{editing.id ? "Save" : "Save as draft"}</button>
          </form>
        )}

        {letters.length === 0 ? <p style={muted}>No newsletters yet.</p> : (
          <div className="border divide-y" style={{ ...card }}>
            {letters.map(n => {
              const st = STATUS[n.status] ?? STATUS.draft;
              const approves = brands.find(b => b.id === n.brandId)?.approves;
              return (
                <div key={n.id} className="p-3 flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "var(--psg-card-border)" }}>
                  <div className="min-w-0">
                    <div className="text-white font-medium">{n.subject}</div>
                    <div className="text-xs" style={muted}>
                      <span style={{ color: n.brand.color ?? undefined }}>{n.brand.name}</span> · <span style={{ color: st.color }}>{st.label}</span>
                      {n.status === "sending" || n.status === "sent" || n.status === "cancelled" ? ` · ${n.sentCount} of ${n.recipients} sent${n.failedCount ? `, ${n.failedCount} failed` : ""}` : ""}
                      {n.sentAt ? ` · ${day(n.sentAt)}` : ` · written ${day(n.createdAt)}`}
                    </div>
                    {n.lastError && <div className="text-xs text-red-400">{n.lastError}</div>}
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <button onClick={() => showPreview(n)} className="text-blue-400 hover:text-blue-300">Preview</button>
                    <button disabled={busy} onClick={() => act(n, "test")} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Send me a test</button>
                    {(n.status === "draft" || n.status === "approved") && <button onClick={() => setEditing({ id: n.id, brandId: String(n.brandId), subject: n.subject, body: n.body })} className="text-blue-400 hover:text-blue-300">Edit</button>}
                    {n.status === "draft" && approves && <button disabled={busy} onClick={() => act(n, "approve")} className="text-emerald-400 hover:text-emerald-300 disabled:opacity-50">Approve and send</button>}
                    {(n.status === "approved" || n.status === "sending") && approves && <button disabled={busy} onClick={() => act(n, "cancel")} className="text-red-400 hover:text-red-300 disabled:opacity-50">Stop</button>}
                    {n.status === "draft" && <button disabled={busy} onClick={() => delLetter(n)} className="text-red-400 hover:text-red-300 disabled:opacity-50">Delete</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {preview && (
          <div className="border p-4 space-y-2" style={card}>
            <div className="flex justify-between items-center"><span className="text-white font-medium">Preview: {preview.subject}</span><button onClick={() => setPreview(null)} className="text-xs" style={muted}>Close</button></div>
            <iframe title="Newsletter preview" sandbox="" srcDoc={`<!doctype html><html><body style="margin:0;background:#fff">${preview.html}</body></html>`} className="w-full bg-white" style={{ height: 520, border: 0 }} />
          </div>
        )}
      </section>

      {/* ── People ── */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">Who gets them</h2>
            <p style={muted}>Only people with recorded consent: confirmed website sign-ups, people added here with how they agreed, and existing client contacts (soft opt-in). Unsubscribing works at once, for every brand.</p>
          </div>
          <div className="flex gap-3">
            <button onClick={() => { setImporting(importing ? null : { brandId: "", clientIds: [] }); setAdding(null); }} className="text-blue-400 hover:text-blue-300">{importing ? "Close" : "Add client contacts"}</button>
            <button onClick={() => { setAdding(adding ? null : { email: "", name: "", organisation: "", brandIds: brands.length === 1 ? [brands[0].id] : [], consentNote: "" }); setImporting(null); }} className={btn} style={blue}>{adding ? "Close" : "+ Add someone"}</button>
          </div>
        </div>

        {adding && (
          <form onSubmit={addContact} className="border p-4 space-y-3" style={card}>
            <div className="grid md:grid-cols-3 gap-3">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Email</span><input type="email" className={inp} style={inpStyle} value={adding.email} onChange={e => setAdding({ ...adding, email: e.target.value })} required /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Name</span><input className={inp} style={inpStyle} value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} /></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Organisation</span><input className={inp} style={inpStyle} value={adding.organisation} onChange={e => setAdding({ ...adding, organisation: e.target.value })} /></label>
            </div>
            <label className="block"><span className="block text-xs mb-1" style={muted}>How and when they agreed to get emails</span><input className={inp} style={inpStyle} value={adding.consentNote} onChange={e => setAdding({ ...adding, consentNote: e.target.value })} placeholder="e.g. Ticked the box on our sign-up sheet at the ABTT show, 12 June" required /></label>
            <div className="flex flex-wrap gap-4">
              {brands.map(b => (
                <label key={b.id} className="flex items-center gap-2 text-white"><input type="checkbox" checked={adding.brandIds.includes(b.id)} onChange={e => setAdding({ ...adding, brandIds: e.target.checked ? [...adding.brandIds, b.id] : adding.brandIds.filter(x => x !== b.id) })} />{b.name}</label>
              ))}
            </div>
            <p className="text-xs" style={muted}>Only add someone who has said yes. If they found us themselves, the website sign-up is better: it checks the address is theirs.</p>
            <button disabled={busy} className={btn} style={blue}>Add</button>
          </form>
        )}

        {importing && people && (
          <div className="border p-4 space-y-3" style={card}>
            <p className="text-xs" style={muted}>Soft opt-in: people at clients who have bought similar services from us may get our news, as long as every email lets them say no. Choose clients whose contacts would expect to hear from this brand. Anyone who has unsubscribed or been erased is never added back.</p>
            <label className="block max-w-xs"><span className="block text-xs mb-1" style={muted}>Onto the list for</span>
              <select className={inp} style={inpStyle} value={importing.brandId} onChange={e => setImporting({ ...importing, brandId: e.target.value })}>
                <option value="">—</option>
                {people.brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select></label>
            <div className="max-h-64 overflow-y-auto grid md:grid-cols-2 xl:grid-cols-3 gap-1">
              {people.clients.map(c => (
                <label key={c.id} className="flex items-center gap-2 text-white"><input type="checkbox" checked={importing.clientIds.includes(c.id)} onChange={e => setImporting({ ...importing, clientIds: e.target.checked ? [...importing.clientIds, c.id] : importing.clientIds.filter(x => x !== c.id) })} />{c.name} <span className="text-xs" style={muted}>({c.withEmail})</span></label>
              ))}
              {!people.clients.length && <p style={muted}>No client contacts have email addresses yet.</p>}
            </div>
            <div className="flex gap-3">
              <button disabled={busy || !importing.brandId || !importing.clientIds.length} onClick={() => runImport(false)} className={btn} style={blue}>Add {importing.clientIds.length || ""} chosen</button>
              {admin && <button disabled={busy || !importing.brandId} onClick={() => runImport(true)} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Add every client</button>}
            </div>
          </div>
        )}

        {people && (
          <>
            <div className="flex flex-wrap gap-3 items-end">
              <label className="block"><span className="block text-xs mb-1" style={muted}>Showing</span>
                <select className={inp} style={inpStyle} value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })}>
                  <option value="subscribed">Getting emails</option>
                  <option value="waiting">Waiting to confirm ({people.waiting})</option>
                  <option value="unsubscribed">Unsubscribed ({people.unsubscribed})</option>
                  <option value="all">Everyone</option>
                </select></label>
              <label className="block"><span className="block text-xs mb-1" style={muted}>Brand</span>
                <select className={inp} style={inpStyle} value={filter.brandId} onChange={e => setFilter({ ...filter, brandId: e.target.value })}>
                  <option value="">All brands</option>
                  {people.brands.map(b => <option key={b.id} value={b.id}>{b.name} ({people.counts[b.id] ?? 0})</option>)}
                </select></label>
              <label className="block flex-1 min-w-[12rem]"><span className="block text-xs mb-1" style={muted}>Search</span><input className={inp} style={inpStyle} value={filter.q} onChange={e => setFilter({ ...filter, q: e.target.value })} placeholder="Name, email or organisation" /></label>
            </div>
            {people.contacts.length === 0 ? <p style={muted}>Nobody here.</p> : (
              <div className="overflow-x-auto border" style={card}>
                <table className="w-full text-xs">
                  <thead><tr style={muted}><th className="text-left font-normal p-2">Who</th><th className="text-left font-normal p-2">Brands</th><th className="text-left font-normal p-2">Consent</th><th className="text-left font-normal p-2">Since</th><th className="p-2" /></tr></thead>
                  <tbody>
                    {people.contacts.map(c => (
                      <tr key={c.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                        <td className="p-2"><div className="text-white">{c.name ?? c.email}</div>{c.name && <div style={muted}>{c.email}</div>}{c.organisation && <div style={muted}>{c.organisation}</div>}</td>
                        <td className="p-2 text-white">{c.brandIds.map(id => people.brands.find(b => b.id === id)?.name).filter(Boolean).join(", ") || "—"}</td>
                        <td className="p-2"><div className="text-white">{consentLabel(c.consentSource)}</div>{c.consentNote && <div style={muted}>{c.consentNote}</div>}</td>
                        <td className="p-2 text-white whitespace-nowrap">{c.state === "unsubscribed" ? <span className="text-red-400">Unsubscribed {day(c.unsubscribedAt)}</span> : c.state === "waiting" ? <span style={muted}>Not confirmed yet</span> : day(c.confirmedAt)}</td>
                        <td className="p-2 text-right whitespace-nowrap space-x-3">
                          {c.state !== "unsubscribed" && <button disabled={busy} onClick={() => unsubscribe(c)} className="text-blue-400 hover:text-blue-300 disabled:opacity-50">Unsubscribe</button>}
                          {admin && <button disabled={busy} onClick={() => erase(c)} className="text-red-400 hover:text-red-300 disabled:opacity-50">Erase</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <ReviewsPanel />

      <ReviewRequestsPanel />

      {/* ── Website sign-up ── */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-white">Sign-up form for a brand&apos;s website</h2>
        <p style={muted}>Give this to whoever looks after the website. People who sign up get an email to confirm; only then are they on the list. {CONSENT_SOURCES.length} ways onto a list, each recorded with the date.</p>
        <label className="block max-w-xs"><span className="block text-xs mb-1" style={muted}>Brand</span>
          <select className={inp} style={inpStyle} value={snippetBrand} onChange={e => setSnippetBrand(e.target.value)}>
            <option value="">—</option>
            {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select></label>
        {snippetBrand && (
          <div className="space-y-2">
            <pre className="border p-3 overflow-x-auto text-xs text-white whitespace-pre" style={card}>{snippet(snippetBrand)}</pre>
            <button onClick={() => navigator.clipboard.writeText(snippet(snippetBrand)).then(() => alertDialog("Copied."), () => alertDialog("Couldn't copy: select the text instead."))} className="text-xs text-blue-400 hover:text-blue-300">Copy</button>
          </div>
        )}
      </section>
    </div>
  );
}
