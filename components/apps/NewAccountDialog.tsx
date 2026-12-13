"use client";

// Apps space, New account (13 Dec 2026): create a demo, trial or standard customer account in one of PSG's apps.
// The form is built from that app's own options (types, plans, discount, extra fields). The app's answer is
// shown as plain text; its link only if the Hub checked it's on that app's own site. A repeat of the same form
// (double click, retry after a time-out) carries the same requestId, so the app makes the account only once.
import { useEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Modal } from "@/components/Modal";
import type { AppDef } from "@/lib/appsFeedCore";
import type { AccountOptions, AccountType, CreateOk } from "@/lib/appsAccountsCore";

const muted = { color: "var(--psg-muted)" };
const inputCls = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inputStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };
const labelCls = "block text-xs font-medium mb-1";

type Form = { type: AccountType | ""; companyName: string; contactName: string; contactEmail: string; plan: string; discountPercent: string; extra: Record<string, string> };
const EMPTY: Form = { type: "", companyName: "", contactName: "", contactEmail: "", plan: "", discountPercent: "", extra: {} };

function FieldError({ id, msg }: { id: string; msg?: string }) {
  return msg ? <p id={id} className="text-xs m-0 mt-1" style={{ color: "#FFB4A8" }} role="alert">{msg}</p> : null;
}

export default function NewAccountDialog({ app, onClose }: { app: Pick<AppDef, "key" | "name">; onClose: () => void }) {
  const [options, setOptions] = useState<AccountOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const [done, setDone] = useState<CreateOk | null>(null);
  // One requestId per distinct form: sending the same form again reuses it; changing anything gets a new one
  const sent = useRef<{ key: string; id: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/apps/${encodeURIComponent(app.key)}/options`, { cache: "no-store" })
      .then(async res => {
        const json = await res.json().catch(() => null);
        if (!live) return;
        if (res.ok && json?.options) {
          const o = json.options as AccountOptions;
          setOptions(o);
          setForm(f => ({ ...f, type: o.types[0]?.key ?? "" }));
        } else setLoadError(typeof json?.error === "string" ? json.error : `Couldn't load ${app.name}'s options (${res.status})`);
      })
      .catch(() => live && setLoadError(`Couldn't load ${app.name}'s options`));
    return () => { live = false; };
  }, [app.key, app.name]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }));
  const errFor = (field: string) => (error?.field === field ? error.msg : undefined);
  // An error for a field on the form goes next to it; anything else goes above the buttons
  const shownFields = options ? ["type", "companyName", "contactName", "contactEmail", ...(options.plans.length ? ["plan"] : []), ...(options.discount ? ["discountPercent"] : []), ...options.extraFields.map(f => `extra.${f.key}`)] : [];
  const planNeeded = !!options && !!form.type && options.planRequiredFor.includes(form.type);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || !options) return;
    const payload = {
      type: form.type, companyName: form.companyName, contactName: form.contactName, contactEmail: form.contactEmail,
      ...(options.plans.length && form.plan ? { plan: form.plan } : {}),
      ...(options.discount && form.discountPercent.trim() ? { discountPercent: Number(form.discountPercent) } : {}),
      ...(options.extraFields.length ? { extra: form.extra } : {}),
    };
    const key = JSON.stringify(payload);
    if (sent.current?.key !== key) sent.current = { key, id: crypto.randomUUID() };
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/apps/${encodeURIComponent(app.key)}/accounts`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...payload, requestId: sent.current.id }),
      });
      const json = await res.json().catch(() => null);
      if (json?.ok === true) { setDone(json as CreateOk); sent.current = null; }
      else setError({ msg: typeof json?.error === "string" ? json.error : `Couldn't create the account (${res.status})`, field: typeof json?.field === "string" ? json.field : undefined });
    } catch {
      setError({ msg: `Couldn't reach the Hub. Press Create again: the same form won't make a second account.` });
    } finally {
      setSending(false);
    }
  }

  function another() {
    setDone(null);
    setError(null);
    setForm({ ...EMPTY, type: options?.types[0]?.key ?? "" });
  }

  return (
    <Modal title={`New account in ${app.name}`} onClose={onClose}>
      {!options && !loadError && <p className="text-sm m-0" style={muted}>Loading {app.name}&apos;s options…</p>}
      {loadError && (
        <div>
          <p className="text-sm m-0" style={{ color: "#FFB4A8" }} role="alert">{loadError}</p>
          <p className="text-xs m-0 mt-2" style={muted}>Accounts can&apos;t be created from the Hub until this is sorted.</p>
        </div>
      )}
      {done && (
        <div className="space-y-3" role="status">
          <p className="text-sm m-0 text-white font-semibold">{done.name ? `${done.name} created` : "Account created"}</p>
          <p className="text-sm m-0 text-white">{done.message}</p>
          {done.invited && <p className="text-sm m-0" style={{ color: "#7FD1A3" }}>Invite email sent</p>}
          <div className="flex flex-wrap items-center gap-3">
            {done.url && (
              <a href={done.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold no-underline" style={{ color: "#C9D2F0" }}>
                Open in {app.name} <ExternalLink size={13} aria-hidden />
              </a>
            )}
            <button type="button" onClick={another} className="px-3 py-1.5 text-sm rounded-lg border text-white" style={{ borderColor: "var(--psg-card-border)", background: "transparent" }}>Create another</button>
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm rounded-lg text-white" style={{ background: "var(--psg-accent, #3B5BDB)" }}>Done</button>
          </div>
        </div>
      )}
      {options && !done && (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <fieldset className="border-0 p-0 m-0" aria-describedby={errFor("type") ? "na-type-err" : undefined}>
            <legend className={labelCls} style={muted}>Type</legend>
            <div className="space-y-2">
              {options.types.map(t => (
                <label key={t.key} className="flex items-start gap-3 cursor-pointer">
                  <input type="radio" name="na-type" value={t.key} checked={form.type === t.key} onChange={() => set("type", t.key)} className="mt-1" disabled={sending} />
                  <span>
                    <span className="text-sm text-white">{t.label}</span>
                    {t.help && <span className="block text-xs" style={muted}>{t.help}</span>}
                  </span>
                </label>
              ))}
            </div>
            <FieldError id="na-type-err" msg={errFor("type")} />
          </fieldset>

          {([["companyName", "Company name", "organization"], ["contactName", "Contact name", "name"], ["contactEmail", "Contact email", "email"]] as const).map(([k, label, ac]) => (
            <div key={k}>
              <label htmlFor={`na-${k}`} className={labelCls} style={muted}>{label}</label>
              <input id={`na-${k}`} type={k === "contactEmail" ? "email" : "text"} autoComplete={ac} maxLength={k === "contactEmail" ? 254 : 120} required
                className={inputCls} style={inputStyle} value={form[k]} onChange={e => set(k, e.target.value)} disabled={sending}
                aria-invalid={!!errFor(k)} aria-describedby={errFor(k) ? `na-${k}-err` : undefined} />
              <FieldError id={`na-${k}-err`} msg={errFor(k)} />
            </div>
          ))}

          {options.plans.length > 0 && (
            <div>
              <label htmlFor="na-plan" className={labelCls} style={muted}>Plan{planNeeded ? "" : " (optional)"}</label>
              <select id="na-plan" className={inputCls} style={inputStyle} value={form.plan} onChange={e => set("plan", e.target.value)} disabled={sending}
                aria-invalid={!!errFor("plan")} aria-describedby={errFor("plan") ? "na-plan-err" : undefined}>
                <option value="">{planNeeded ? "Choose a plan" : "No plan"}</option>
                {options.plans.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              {options.plans.find(p => p.key === form.plan)?.help && <p className="text-xs m-0 mt-1" style={muted}>{options.plans.find(p => p.key === form.plan)?.help}</p>}
              <FieldError id="na-plan-err" msg={errFor("plan")} />
            </div>
          )}

          {options.discount && (
            <div>
              <label htmlFor="na-discount" className={labelCls} style={muted}>Discount % (optional)</label>
              <input id="na-discount" type="number" min={0} max={100} step={1} inputMode="numeric" className={`${inputCls} max-w-[8rem]`} style={inputStyle}
                value={form.discountPercent} onChange={e => set("discountPercent", e.target.value)} disabled={sending}
                aria-invalid={!!errFor("discountPercent")} aria-describedby={errFor("discountPercent") ? "na-discount-err" : undefined} />
              <FieldError id="na-discount-err" msg={errFor("discountPercent")} />
            </div>
          )}

          {options.extraFields.map(f => {
            const id = `na-extra-${f.key}`, field = `extra.${f.key}`, v = form.extra[f.key] ?? "";
            const change = (val: string) => setForm(x => ({ ...x, extra: { ...x.extra, [f.key]: val } }));
            return (
              <div key={f.key}>
                <label htmlFor={id} className={labelCls} style={muted}>{f.label}{f.required ? "" : " (optional)"}</label>
                {f.type === "select" ? (
                  <select id={id} className={inputCls} style={inputStyle} value={v} onChange={e => change(e.target.value)} disabled={sending} aria-invalid={!!errFor(field)} aria-describedby={errFor(field) ? `${id}-err` : undefined}>
                    <option value="">Choose…</option>
                    {f.options?.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </select>
                ) : (
                  <input id={id} type="text" maxLength={200} className={inputCls} style={inputStyle} value={v} onChange={e => change(e.target.value)} disabled={sending} aria-invalid={!!errFor(field)} aria-describedby={errFor(field) ? `${id}-err` : undefined} />
                )}
                {f.help && <p className="text-xs m-0 mt-1" style={muted}>{f.help}</p>}
                <FieldError id={`${id}-err`} msg={errFor(field)} />
              </div>
            );
          })}

          {options.note && <p className="text-xs m-0" style={muted}>{options.note}</p>}
          {error && !(error.field && shownFields.includes(error.field)) && <p className="text-sm m-0" style={{ color: "#FFB4A8" }} role="alert">{error.msg}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-3 py-2 text-sm rounded-lg border text-white" style={{ borderColor: "var(--psg-card-border)", background: "transparent" }}>Cancel</button>
            <button type="submit" disabled={sending || !form.type} className="px-4 py-2 text-sm font-semibold rounded-lg text-white disabled:opacity-60" style={{ background: "var(--psg-accent, #3B5BDB)", cursor: sending ? "wait" : "pointer" }}>
              {sending ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
