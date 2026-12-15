"use client";

// Storage (15 Dec 2026): the logo on a booking's inventory PDFs. A booking for one of our productions
// uses the show's logo; for anyone else's show, upload theirs here.
import Link from "next/link";
import { useRef, useState } from "react";
import { alertDialog } from "@/components/Dialogs";
import { bookingLogoUrl } from "@/lib/storageBookingLogo";
import { card, muted, type BookingRow } from "../BookingForm";

export default function BookingLogo({ b, onChange }: { b: BookingRow; onChange: (x: { logoAt: string | null; logoName: string | null }) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = bookingLogoUrl(b);
  const fromShow = !!b.production?.logoUrl;

  async function upload(f: File) {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("logo", f);
      const r = await fetch(`/api/storage/bookings/${b.id}/logo`, { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { await alertDialog(j.error ?? "The logo didn't upload"); return; }
      onChange({ logoAt: j.logoAt, logoName: j.logoName });
    } finally { setBusy(false); if (file.current) file.current.value = ""; }
  }
  async function remove() {
    setBusy(true);
    try { const r = await fetch(`/api/storage/bookings/${b.id}/logo`, { method: "DELETE" }); if (r.ok) onChange({ logoAt: null, logoName: null }); }
    finally { setBusy(false); }
  }

  return (
    <section className="rounded-lg border p-4 flex flex-col gap-2" style={card} aria-label="Logo">
      <h2 className="text-base font-bold text-white m-0">Logo</h2>
      {url && (
        <span style={{ background: "#fff", padding: 6, borderRadius: 6, alignSelf: "flex-start", display: "flex" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the show's or client's own logo */}
          <img src={url} alt="Booking logo" style={{ maxHeight: 64, maxWidth: 220, objectFit: "contain" }} />
        </span>
      )}
      {fromShow ? (
        <p className="text-sm m-0" style={muted}>From the production <Link href={`/productions/${b.production!.id}`} style={{ color: "#C9D2F0" }}>{b.production!.name}</Link>. Change it on the production.</p>
      ) : (
        <>
          <p className="text-sm m-0" style={muted}>{url ? `${b.logoName ?? "Uploaded logo"}. ` : "Not one of our productions, so upload the show's or client's logo. "}It goes on the inventory PDFs.</p>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
          <span className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => file.current?.click()} className="px-3 py-1.5 rounded text-sm font-bold" style={{ border: "1px solid #C9D2F0", color: "#C9D2F0" }}>{busy ? "Saving…" : url ? "Change logo" : "Upload logo"}</button>
            {url && <button type="button" disabled={busy} onClick={() => void remove()} className="px-3 py-1.5 rounded text-sm" style={{ border: "1px solid #7F8BC2", color: "#C9D2F0" }}>Take it off</button>}
          </span>
        </>
      )}
    </section>
  );
}
