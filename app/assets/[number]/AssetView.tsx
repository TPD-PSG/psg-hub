"use client";

// Assets (15 Dec 2026): one asset: its details (change them), photos and receipts, its label, and
// its history. Book value from Sage shows to Finance and directors only.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { alertDialog, confirmDialog } from "@/components/Dialogs";
import { FILE_KINDS, MAX_ASSET_FILES } from "@/lib/assetsCore";
import { fmtDate, fmtDateTime, fmtMoney } from "@/lib/format";
import { shrinkPhoto } from "@/lib/shrinkPhoto";
import AssetForm from "../AssetForm";
import AssetChecks from "../AssetChecks";
import AssetHolder, { type IssueRow } from "../AssetHolder";
import AssetMachine from "../AssetMachine";
import AssetCare from "../AssetCare";
import AssetMove from "../AssetMove";
import { btn, btnMain, card, fileAsDataUrl, muted, Row, send, StatusBadge, typeLabel, type AssetEventRow, type AssetRow } from "../ui";

export type AssetData = { asset: AssetRow; events: AssetEventRow[]; issues: IssueRow[]; seeValue: boolean; me?: number | null; canDelete?: boolean };

export default function AssetView({ initial, added }: { initial: AssetData; added?: boolean }) {
  const [a, setA] = useState(initial.asset);
  const [events, setEvents] = useState(initial.events);
  const [issues, setIssues] = useState(initial.issues ?? []);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  // Directors can delete an asset added by mistake (16 Dec 2026)
  async function remove() {
    if (!(await confirmDialog(`Delete ${a.number} ${a.name}? Its photos, receipts, checks and history go too, and it can't be got back. If it's really gone, use Dispose of it instead so the record stays.`, { danger: true, confirmLabel: "Delete it" }))) return;
    setBusy(true);
    try { if (await send(`/api/assets/${a.id}`, "DELETE")) router.push("/assets"); } finally { setBusy(false); }
  }
  const reload = async () => { const r = await fetch(`/api/assets/${a.id}`); if (r.ok) { const j = await r.json(); setA(j.asset); setEvents(j.events); setIssues(j.issues ?? []); } };

  async function upload(files: File[], kind: string) {
    if (!files.length) return;
    if (files.length + a.files.length > MAX_ASSET_FILES) { await alertDialog(`${MAX_ASSET_FILES} files at most on an asset.`); return; }
    setBusy(true);
    try {
      const out = await Promise.all(files.map(async f => { const s = f.type.startsWith("image/") ? await shrinkPhoto(f) : f; return { name: s.name, kind, dataUrl: await fileAsDataUrl(s) }; }));
      if (await send(`/api/assets/${a.id}/files`, "POST", { files: out })) await reload();
    } finally { setBusy(false); }
  }
  async function delFile(id: number, name: string) {
    if (!(await confirmDialog(`Delete ${name}? It can't be got back.`, { danger: true, confirmLabel: "Delete" }))) return;
    if (await send(`/api/asset-files/${id}`, "DELETE")) await reload();
  }
  const photos = a.files.filter(f => f.kind === "photo" && f.mime.startsWith("image/"));
  const papers = a.files.filter(f => !(f.kind === "photo" && f.mime.startsWith("image/")));
  const inWarranty = a.warrantyEnd && new Date(a.warrantyEnd) >= new Date();

  return (
    <div className="flex flex-col gap-5">
      <div className="text-[13px]" style={muted}><Link href="/assets" style={{ color: "#C9D2F0" }}>Assets</Link> › {a.number}</div>
      {added && <p className="text-sm m-0 rounded-lg border p-3" style={{ ...card, color: "#fff" }}>Added as <strong>{a.number}</strong>. Print its label, then add a photo and the receipt.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white m-0"><span style={{ fontFamily: "monospace" }}>{a.number}</span> · {a.name}</h1>
          <p className="text-sm m-0 flex gap-2 items-center flex-wrap" style={muted}>{a.entity.name} · {typeLabel(a.type)} <StatusBadge s={a.status} /></p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <a href={`/assets/labels?ids=${a.id}`} target="_blank" rel="noreferrer" className="no-underline" style={btn}>Print label</a>
          {!editing && <button type="button" onClick={() => setEditing(true)} style={btnMain}>Change details</button>}
          {initial.canDelete && !editing && <button type="button" disabled={busy} onClick={() => void remove()} style={{ ...btn, borderColor: "#FFB4A8", color: "#FFB4A8" }}>Delete</button>}
        </div>
      </div>

      {editing ? (
        <section className="rounded-lg border p-4" style={card}>
          <AssetForm asset={a} onSaved={async x => { setA(x); setEditing(false); await reload(); }} onCancel={() => setEditing(false)} />
        </section>
      ) : (
        <section className="rounded-lg border p-4 grid gap-x-8 gap-y-1" style={{ ...card, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
          <div>
            <Row a="Make and model" b={[a.make, a.model].filter(Boolean).join(" ") || "—"} />
            <Row a="Serial" b={a.serial ?? "—"} />
            <Row a="Where it lives" b={a.location ?? "Not set"} />
            {a.type === "vehicle" && <Row a="Night Run" b={a.nightRunRef ?? "Not linked yet"} />}
            {a.notes && <Row a="Notes" b={a.notes} />}
          </div>
          <div>
            <Row a="Bought from" b={a.supplier ? <Link href={`/suppliers?q=${encodeURIComponent(a.supplier.name)}`} style={{ color: "#C9D2F0" }}>{a.supplier.name}</Link> : a.supplierName ?? "—"} />
            <Row a="Date bought" b={a.boughtAt ? fmtDate(a.boughtAt) : "—"} />
            <Row a="Cost" b={a.cost != null ? `${fmtMoney(a.cost)} ex VAT` : "—"} />
            <Row a="Warranty" b={a.warrantyEnd ? `${inWarranty ? "Until" : "Ended"} ${fmtDate(a.warrantyEnd)}` : "—"} />
            <Row a="Replacement value" b={a.replacementValue != null ? fmtMoney(a.replacementValue) : "—"} />
            <Row a="Sage fixed asset" b={a.sageRef ?? "—"} />
            {initial.seeValue && <Row a="Book value (Sage)" b={a.bookValue != null ? `${fmtMoney(a.bookValue)}${a.bookValueAt ? ` on ${fmtDate(a.bookValueAt)}` : ""}` : "Not read from Sage yet"} />}
          </div>
        </section>
      )}

      <AssetMachine asset={a} me={initial.me ?? null} open={issues.find(i => !i.returnedAt) ?? null} onChange={async j => { setA(j.asset); setIssues(j.issues); await reload(); }} />

      <AssetHolder asset={a} issues={issues} onChange={async j => { setA(j.asset); setIssues(j.issues); await reload(); }} />

      <AssetChecks assetId={a.id} onChange={reload} />

      <AssetCare asset={a} onAsset={async x => { setA(x); await reload(); }} />

      <AssetMove asset={a} onDone={reload} />

      <section className="rounded-lg border p-4 flex flex-col gap-3" style={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-white m-0">Photos and receipts</h2>
          <span className="flex gap-2 flex-wrap">
            <label style={{ ...btn, cursor: busy ? "wait" : "pointer" }}>Add a photo<input type="file" accept="image/*" multiple hidden disabled={busy} onChange={e => { const fl = [...(e.target.files ?? [])]; e.target.value = ""; upload(fl, "photo"); }} /></label>
            <label style={{ ...btn, cursor: busy ? "wait" : "pointer" }}>Add the receipt<input type="file" accept="image/*,application/pdf" hidden disabled={busy} onChange={e => { const fl = [...(e.target.files ?? [])]; e.target.value = ""; upload(fl, "receipt"); }} /></label>
          </span>
        </div>
        {!a.files.length && <p className="text-sm m-0" style={muted}>None yet.</p>}
        {photos.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {photos.map(p => (
              <span key={p.id} className="relative">
                <a href={`/api/asset-files/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a private photo */}
                  <img src={`/api/asset-files/${p.id}`} alt={p.name} style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 6 }} />
                </a>
                <button type="button" onClick={() => delFile(p.id, p.name)} aria-label={`Delete ${p.name}`} className="absolute top-1 right-1 text-xs px-1.5 rounded" style={{ background: "#000C3B", color: "#fff", border: 0 }}>×</button>
              </span>
            ))}
          </div>
        )}
        {papers.map(p => (
          <div key={p.id} className="flex items-center gap-3 text-sm">
            <a href={`/api/asset-files/${p.id}`} target="_blank" rel="noreferrer" style={{ color: "#C9D2F0" }}>{p.name}</a>
            <span style={muted}>{FILE_KINDS[p.kind as keyof typeof FILE_KINDS] ?? p.kind} · {fmtDate(p.createdAt)}</span>
            <button type="button" onClick={() => delFile(p.id, p.name)} className="text-xs" style={{ color: "#FFB4BE", background: "none", border: 0 }}>Delete</button>
          </div>
        ))}
      </section>

      <section className="rounded-lg border p-4 flex flex-col gap-2" style={card}>
        <h2 className="text-lg font-bold text-white m-0">History</h2>
        {events.length === 0 ? <p className="text-sm m-0" style={muted}>Nothing yet.</p> : (
          <ul className="m-0 p-0 flex flex-col gap-1.5" style={{ listStyle: "none" }}>
            {events.map(e => (
              <li key={e.id} className="text-sm"><span style={muted}>{fmtDateTime(e.at)}</span> · <span className="text-white">{e.text}</span>{e.userName ? <span style={muted}> · {e.userName}</span> : null}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
