"use client";

// Group H&S stage 7 (11 Dec 2026): Show RAMS and CPPs (board 9). Show packs (risk assessments, method
// statements and Construction Phase Plans for shows and events with no outside H&S consultant), the
// library of show RAs to copy from, who can sign, and the templates.
import { useState } from "react";
import Link from "next/link";
import { CDM_KIND_SHORT } from "@/lib/hsCdmCore";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { alertDialog } from "@/components/Dialogs";
import { BAND_COLOUR, BAND_LABEL, bandOf } from "@/lib/hsCore";
import { DISPLAY_LABEL } from "@/lib/hsRaCore";
import { MS_LIB_STATUS_LABEL, PACK_STATUS_LABEL, type PackStatus } from "@/lib/hsShowCore";
import type { ShowRamsPage } from "@/lib/hsShow";
import { RaImportExcel } from "@/components/RaImportExcel";
import { PhaseTicks } from "@/components/PhaseTicks";
import { phasesFrom } from "@/lib/hsRaImportCore";

const card = { backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" };
const muted = { color: "var(--psg-muted)" };
const primary = { background: "#C9D2F0", color: "#000C3B" };
const outline = { border: "1px solid #C9D2F0", color: "#C9D2F0" };
const field = "text-sm rounded px-2 py-1.5 border w-full";
const fieldStyle = { borderColor: "var(--psg-card-border)", backgroundColor: "rgba(255,255,255,0.04)", color: "#fff" };
const day = (s: string | Date) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const STATUS_STYLE: Record<PackStatus, React.CSSProperties> = {
  draft: { background: "#1E2A55", color: "#C9D2F0" }, review: { background: "#2A2410", color: "#F2C46B" },
  countersign: { background: "#2A2410", color: "#F2C46B" }, signed: { background: "#123B2C", color: "#7FE0A8" },
};

async function send(url: string, method: string, body?: unknown) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { await alertDialog(j.error ?? "That didn't work"); return null; }
  return j;
}

function Score({ n, bands }: { n: number | null; bands: ShowRamsPage["bands"] }) {
  if (!n) return <span style={muted}>—</span>;
  const b = bandOf(n, bands), c = BAND_COLOUR[b];
  return <span className="inline-block text-center font-bold text-xs px-1.5 py-0.5 min-w-[78px]" style={{ background: c.bg, color: c.fg }}>{n} {BAND_LABEL[b].toUpperCase()}</span>;
}

function NewPack({ data, onClose }: { data: ShowRamsPage; onClose: () => void }) {
  const router = useRouter();
  const [pid, setPid] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!pid) return alertDialog("Pick the production");
    setBusy(true);
    const j = await send("/api/hs/show-packs", "POST", { productionId: Number(pid) });
    setBusy(false);
    if (j) router.push(`/productions/${j.productionId}?section=hs`);
  }
  return (
    <Modal title="New show pack" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm m-0" style={muted}>The pack lives on the production (Productions › H&amp;S) and shows here too. Add its risk assessments by phase from the library, then send it for review.</p>
        <label className="block text-xs font-semibold" style={muted}>Production or event
          <select className={field + " mt-1"} style={fieldStyle} value={pid} onChange={e => setPid(e.target.value)}>
            <option value="">Pick one…</option>
            {data.productions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        {data.productions.length === 0 && <p className="text-xs m-0" style={muted}>Every production you can see already has a pack.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Starting…" : "Start the pack"}</button>
        </div>
      </div>
    </Modal>
  );
}

function NewLibraryRa({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [phases, setPhases] = useState("");
  const [busy, setBusy] = useState(false);
  async function go(toWrite: boolean) {
    if (!title.trim()) return alertDialog("What's the activity?");
    setBusy(true);
    const j = await send("/api/hs/show-packs/library", "POST", { title, phases, toWrite });
    setBusy(false);
    if (j) { if (toWrite) { onClose(); router.refresh(); } else router.push(`/health-safety/risk-assessments/${j.id}`); }
  }
  return (
    <Modal title="Add to the library" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Activity
          <input className={field + " mt-1"} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Fly floor and loading gallery" />
        </label>
        <label className="block text-xs font-semibold" style={muted}>Phases it&apos;s usually used in
          <input className={field + " mt-1"} style={fieldStyle} value={phases} onChange={e => setPhases(e.target.value)} placeholder="e.g. Get-in, tech, show" />
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => go(true)} disabled={busy} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Mark To write</button>
          <button type="button" onClick={() => go(false)} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>Write it now</button>
        </div>
      </div>
    </Modal>
  );
}

function AddToShow({ data, lib, onClose }: { data: ShowRamsPage; lib: ShowRamsPage["library"][number]; onClose: () => void }) {
  const router = useRouter();
  const packs = data.packs.filter(p => !p.archived);
  const [picked, setPicked] = useState<number[]>(packs.length === 1 ? [packs[0].id] : []);
  const [phases, setPhases] = useState<string[]>(() => phasesFrom(lib.phases, "get_in"));
  const [busy, setBusy] = useState(false);
  const copies = picked.length * phases.length;
  async function go() {
    if (!picked.length) return alertDialog("Tick at least one show");
    if (!phases.length) return alertDialog("Tick at least one phase");
    setBusy(true);
    const ids: number[] = [];
    for (const pack of picked) {
      const j = await send(`/api/hs/show-packs/${pack}/ras`, "POST", { items: phases.map(phase => ({ libraryId: lib.id, phase })) });
      if (!j) break;
      ids.push(...(j.ids ?? []));
    }
    setBusy(false);
    if (ids.length === 1) return router.push(`/health-safety/risk-assessments/${ids[0]}`);
    if (ids.length) { onClose(); router.refresh(); await alertDialog(`Copied ${ids.length} times. Each is a draft in its show's pack, to change for the show.`); }
  }
  const toggle = (id: number) => setPicked(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]));
  return (
    <Modal title={`Add "${lib.title}" to shows`} onClose={onClose}>
      <div className="space-y-3">
        {lib.inDate ? <p className="text-sm m-0 px-3 py-2 rounded" style={{ background: "#123B2C", color: "#7FE0A8" }}>Signed and in date in the library: it goes into the show signed, ready to use.</p>
          : <p className="text-sm m-0 px-3 py-2 rounded" style={{ background: "#2A2410", color: "#F2C46B" }}>{lib.status === "current" ? "Its review is due in the library" : `This library RA isn't signed yet${lib.status === "to_write" ? " (it's still to write)" : ""}`}: it goes in as a draft to finish and sign for the show.</p>}
        <fieldset className="m-0 p-0 border-0">
          <legend className="text-xs font-semibold" style={muted}>Shows</legend>
          {packs.length === 0 ? <p className="text-sm m-0 mt-1" style={muted}>No show packs yet.</p> : (
            <div className="mt-1 max-h-48 overflow-y-auto space-y-1">
              {packs.map(p => <label key={p.id} className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} /> {p.show}</label>)}
            </div>
          )}
        </fieldset>
        <div>
          <p className="text-xs font-semibold m-0" style={muted}>Phases</p>
          <PhaseTicks value={phases} onChange={setPhases} />
        </div>
        <p className="text-xs m-0" style={muted}>One copy for each show and phase ticked{copies > 1 ? ` (${copies} copies)` : ""}, each with the show&apos;s own ref{lib.inDate ? ", already signed" : ", as a draft to change for the show and sign"}.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy || !copies} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Copying…" : copies > 1 ? `Copy ${copies} times` : "Copy into the show"}</button>
        </div>
      </div>
    </Modal>
  );
}
/** Tick the shows a library method statement goes into: one draft copy in each show's pack. */
function AddMsToShows({ data, lib, onClose }: { data: ShowRamsPage; lib: ShowRamsPage["msLibrary"][number]; onClose: () => void }) {
  const router = useRouter();
  const packs = data.packs.filter(p => !p.archived);
  const [picked, setPicked] = useState<number[]>(packs.length === 1 ? [packs[0].id] : []);
  const [busy, setBusy] = useState(false);
  const toggle = (id: number) => setPicked(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]));
  async function go() {
    if (!picked.length) return alertDialog("Tick at least one show");
    setBusy(true);
    const ids: number[] = [];
    for (const pack of picked) {
      const j = await send(`/api/hs/show-packs/${pack}/methods`, "POST", { libraryIds: [lib.id] });
      if (!j) break;
      ids.push(...(j.ids ?? []));
    }
    setBusy(false);
    if (ids.length === 1) return router.push(`/health-safety/method-statements/${ids[0]}`);
    if (ids.length) { onClose(); router.refresh(); await alertDialog(`Copied into ${ids.length} shows. Each is a draft in its show's pack: link the show's risk assessments, then it's signed off with the pack.`); }
  }
  return (
    <Modal title={`Add "${lib.title}" to shows`} onClose={onClose}>
      <div className="space-y-3">
        <fieldset className="m-0 p-0 border-0">
          <legend className="text-xs font-semibold" style={muted}>Shows</legend>
          {packs.length === 0 ? <p className="text-sm m-0 mt-1" style={muted}>No show packs yet.</p> : (
            <>
              <div className="flex gap-3 text-xs mt-1">
                <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked(packs.map(p => p.id))}>Tick all</button>
                <button type="button" className="text-blue-300 hover:underline bg-transparent" onClick={() => setPicked([])}>Untick all</button>
              </div>
              <div className="mt-1 max-h-60 overflow-y-auto space-y-1">
                {packs.map(p => <label key={p.id} className="flex items-center gap-2 text-sm text-white"><input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} /> {p.show}</label>)}
              </div>
            </>
          )}
        </fieldset>
        {lib.status === "signed" ? <p className="text-sm m-0 px-3 py-2 rounded" style={{ background: "#123B2C", color: "#7FE0A8" }}>Signed and in date in the library: it goes into each show signed.</p> : <p className="text-sm m-0 px-3 py-2 rounded" style={{ background: "#2A2410", color: "#F2C46B" }}>{lib.status === "review_due" ? "Its review is due in the library" : "It isn't signed in the library yet"}: it goes in as a draft to change for the show and sign off with the pack.</p>}
        <p className="text-xs m-0" style={muted}>One copy in each show ticked, numbered on from that show&apos;s last method statement.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy || !picked.length} className="px-3 py-1.5 text-sm font-bold disabled:opacity-50" style={primary}>{busy ? "Copying…" : picked.length > 1 ? `Copy into ${picked.length} shows` : "Copy into the show"}</button>
        </div>
      </div>
    </Modal>
  );
}

function NewLibraryMs({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [phases, setPhases] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!title.trim()) return alertDialog("What's the activity?");
    setBusy(true);
    const j = await send("/api/hs/ms-library", "POST", { title, phases });
    setBusy(false);
    if (j) router.push(`/health-safety/method-statements/library/${j.id}`);
  }
  return (
    <Modal title="Add a method statement to the library" onClose={onClose}>
      <div className="space-y-3">
        <label className="block text-xs font-semibold" style={muted}>Activity
          <input className={field + " mt-1"} style={fieldStyle} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Get-in and fit-up" />
        </label>
        <label className="block text-xs font-semibold" style={muted}>Usually used in
          <input className={field + " mt-1"} style={fieldStyle} value={phases} onChange={e => setPhases(e.target.value)} placeholder="e.g. Get-in, get-out" />
        </label>
        <p className="text-xs m-0" style={muted}>Next you write the steps, PPE and equipment. Shows tick it to copy it into their pack.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm font-semibold" style={outline}>Cancel</button>
          <button type="button" onClick={go} disabled={busy} className="px-3 py-1.5 text-sm font-bold" style={primary}>{busy ? "Adding…" : "Add and write it"}</button>
        </div>
      </div>
    </Modal>
  );
}

export default function ShowRamsView({ data }: { data: ShowRamsPage }) {
  const [newPack, setNewPack] = useState(false);
  const [newLib, setNewLib] = useState(false);
  const [newMsLib, setNewMsLib] = useState(false);
  const [addingMs, setAddingMs] = useState<ShowRamsPage["msLibrary"][number] | null>(null);
  const [importing, setImporting] = useState(false);
  const router = useRouter();
  const [adding, setAdding] = useState<ShowRamsPage["library"][number] | null>(null);
  const packs = data.packs.filter(p => !p.archived);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h2 className="text-lg font-bold text-white m-0">Show RAMS and CPPs</h2>
          <p className="text-sm m-0 mt-1" style={muted}>Risk assessments, method statements and Construction Phase Plans for shows and events when there&apos;s no outside H&amp;S consultant.</p>
        </div>
        <button type="button" onClick={() => setNewPack(true)} className="px-3 py-1.5 text-sm font-bold" style={primary}>+ New show pack</button>
      </div>

      <section className="rounded-lg border p-4" style={card} aria-labelledby="packs-h">
        <h3 id="packs-h" className="text-sm font-bold text-white m-0 mb-3">Show packs</h3>
        {packs.length === 0 ? <p className="text-sm m-0" style={muted}>No show packs yet. Start one here or on a production&apos;s H&amp;S tab.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase" style={muted}><th className="py-2 pr-3">Show</th><th className="py-2 pr-3">Company</th><th className="py-2 pr-3">Who wrote it</th><th className="py-2 pr-3">RAs</th><th className="py-2 pr-3">Status</th><th className="py-2">Next</th></tr></thead>
              <tbody>
                {packs.map(p => (
                  <tr key={p.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-2 pr-3"><Link href={`/productions/${p.productionId}?section=hs`} className="text-white font-semibold hover:underline">{p.show}</Link></td>
                    <td className="py-2 pr-3" style={muted}>{p.company}</td>
                    <td className="py-2 pr-3" style={muted}>{p.who}</td>
                    <td className="py-2 pr-3 text-white">{p.ras}</td>
                    <td className="py-2 pr-3"><span className="text-xs font-bold px-2 py-0.5" style={STATUS_STYLE[p.status]}>{PACK_STATUS_LABEL[p.status]}</span></td>
                    <td className="py-2" style={muted}>{p.next ? `${p.next.what} ${day(p.next.at)}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {data.cdmWaiting.length > 0 && (
        <section className="rounded-lg border p-4" style={card} aria-labelledby="cdm-h">
          <h3 id="cdm-h" className="text-sm font-bold text-white m-0 mb-2">CDM appointment letters waiting</h3>
          <ul className="list-none m-0 p-0">
            {data.cdmWaiting.map(l => (
              <li key={l.id} className="border-t first:border-t-0 py-2 flex flex-wrap items-center gap-2 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                <Link href={`/productions/${l.productionId}?section=hs`} className="text-white hover:underline mr-auto">{l.show}: {CDM_KIND_SHORT[l.kind]} · {l.partyName}</Link>
                <span className="text-xs" style={muted}>{l.status === "sent" ? `Waiting for their signature${l.sentAt ? ` since ${day(l.sentAt)}` : ""}` : "Waiting for a director to countersign"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <section className="rounded-lg border p-4" style={card} aria-labelledby="lib-h">
          <div className="flex flex-wrap items-start gap-2 mb-3">
            <div className="mr-auto">
              <h3 id="lib-h" className="text-sm font-bold text-white m-0">Library of show risk assessments</h3>
              <p className="text-xs m-0 mt-1" style={muted}>Written once in the group layout, reviewed by the competent person, then copied into a show and changed for it.</p>
            </div>
            {data.me.editLibrary && <button type="button" onClick={() => setImporting(true)} className="px-3 py-1 text-xs font-bold" style={outline}>Import Excel or PDF</button>}
            {data.me.editLibrary && <button type="button" onClick={() => setNewLib(true)} className="px-3 py-1 text-xs font-bold" style={outline}>+ Library RA</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs uppercase" style={muted}><th className="py-2 pr-3">Activity</th><th className="py-2 pr-3">Phases</th><th className="py-2 pr-3">Usual after controls</th><th className="py-2 pr-3">Status</th><th className="py-2" /></tr></thead>
              <tbody>
                {data.library.map(l => (
                  <tr key={l.id} className="border-t" style={{ borderColor: "var(--psg-card-border)" }}>
                    <td className="py-2 pr-3"><Link href={`/health-safety/risk-assessments/${l.id}`} className="text-white hover:underline">{l.title}</Link><span className="block text-xs" style={muted}>{l.ref}</span></td>
                    <td className="py-2 pr-3" style={muted}>{l.phases ?? "—"}</td>
                    <td className="py-2 pr-3"><Score n={l.after} bands={data.bands} /></td>
                    <td className="py-2 pr-3 text-xs" style={muted}>{DISPLAY_LABEL[l.display]}</td>
                    <td className="py-2 text-right"><button type="button" onClick={() => setAdding(l)} className="px-2 py-1 text-xs font-bold whitespace-nowrap" style={outline}>Add to a show</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-lg border p-4" style={card} aria-labelledby="mslib-h">
            <div className="flex items-start gap-2 mb-2">
              <h3 id="mslib-h" className="text-sm font-bold text-white m-0 mr-auto">Library of method statements</h3>
              {data.me.editLibrary && <button type="button" onClick={() => setNewMsLib(true)} className="px-2 py-1 text-xs font-bold whitespace-nowrap" style={outline}>+ Library MS</button>}
            </div>
            <p className="text-xs m-0 mb-2" style={muted}>Ticked on a show&apos;s H&amp;S tab to copy them in, then changed for the show.</p>
            {data.msLibrary.length === 0 ? <p className="text-sm m-0" style={muted}>None yet.{data.me.editLibrary ? " Add one, or save a show's method statement to the library." : ""}</p> : (
              <ul className="m-0 p-0 list-none">
                {data.msLibrary.map(l => (
                  <li key={l.id} className="py-1.5 border-t first:border-t-0 text-sm" style={{ borderColor: "var(--psg-card-border)" }}>
                    <div className="flex items-start gap-2">
                      <div className="mr-auto min-w-0">
                        <Link href={`/health-safety/method-statements/library/${l.id}`} className="text-white hover:underline">{l.title}</Link>
                        <span className="block text-xs" style={muted}>{[l.phases, l.summary].filter(Boolean).join(" · ")}{l.phases || l.summary ? " · " : ""}<span style={{ color: l.status === "signed" ? "#7FE0A8" : "#F2C46B" }}>{MS_LIB_STATUS_LABEL[l.status]}</span></span>
                      </div>
                      <button type="button" onClick={() => setAddingMs(l)} className="px-2 py-0.5 text-xs font-bold whitespace-nowrap" style={outline}>Add to shows</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-lg border p-4" style={card} aria-labelledby="sign-h">
            <h3 id="sign-h" className="text-sm font-bold text-white m-0 mb-2">Who can sign</h3>
            <dl className="text-sm m-0 space-y-2">
              <div><dt className="text-xs font-semibold" style={muted}>Writes</dt><dd className="m-0 text-white">Production managers (the show&apos;s team)</dd></div>
              <div><dt className="text-xs font-semibold" style={muted}>Reviews</dt><dd className="m-0 text-white">The competent person named on each pack, or an H&amp;S lead</dd></div>
              <div><dt className="text-xs font-semibold" style={muted}>Countersigns</dt><dd className="m-0 text-white">Directors ({data.directors})</dd></div>
              <div><dt className="text-xs font-semibold" style={muted}>High after controls</dt><dd className="m-0 text-white">Can&apos;t be countersigned until a director agrees the extra actions</dd></div>
            </dl>
          </section>
          <section className="rounded-lg border p-4" style={card} aria-labelledby="tpl-h">
            <h3 id="tpl-h" className="text-sm font-bold text-white m-0 mb-2">Templates</h3>
            <dl className="text-sm m-0 space-y-2">
              <div><dt className="text-xs font-semibold" style={muted}>Risk assessment</dt><dd className="m-0 text-white">Group layout, A4 landscape</dd></div>
              <div><dt className="text-xs font-semibold" style={muted}>Method statement</dt><dd className="m-0 text-white">Sequence, people, PPE, equipment</dd></div>
              <div><dt className="text-xs font-semibold" style={muted}>Construction Phase Plan</dt><dd className="m-0 text-white">PSG&apos;s CPP template (CDM 2015), one per venue</dd></div>
            </dl>
          </section>
        </div>
      </div>

      {newPack && <NewPack data={data} onClose={() => setNewPack(false)} />}
      {newLib && <NewLibraryRa onClose={() => setNewLib(false)} />}
      {newMsLib && <NewLibraryMs onClose={() => setNewMsLib(false)} />}
      {addingMs && <AddMsToShows data={data} lib={addingMs} onClose={() => setAddingMs(null)} />}
      {importing && <RaImportExcel target="library" onClose={() => setImporting(false)} onDone={() => router.refresh()} />}
      {adding && <AddToShow data={data} lib={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}
