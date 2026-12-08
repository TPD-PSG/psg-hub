// Someone's own hotel stays on a crew job (8 Dec 2026): in the crew app and on their booking link.
// Hotel, address (with a map link), phone, dates and nights, booking ref, breakfast, van parking, notes.
import type { MyStay } from "@/lib/crewStayCore";

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function MyStays({ stays, muted, link }: { stays: MyStay[]; muted: React.CSSProperties; link: React.CSSProperties }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {stays.map((s, i) => (
        <div key={i}>
          <p style={{ margin: 0, fontWeight: 700 }}>{s.hotel}</p>
          <p style={{ margin: "2px 0 0" }}>{day(s.checkIn)} to {day(s.checkOut)} · {s.nights} night{s.nights === 1 ? "" : "s"}</p>
          {s.ref && <p style={{ margin: "2px 0 0" }}>Booking ref: <strong>{s.ref}</strong></p>}
          {(s.breakfast || s.vanParking) && <p style={{ margin: "2px 0 0" }}>{[s.breakfast && "Breakfast included", s.vanParking && "Van parking"].filter(Boolean).join(" · ")}</p>}
          {s.address && <p style={{ margin: "2px 0 0", ...muted }}><a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.hotel}, ${s.address}`)}`} target="_blank" rel="noreferrer" style={link}>{s.address}</a></p>}
          {s.phone && <p style={{ margin: "2px 0 0" }}><a href={`tel:${s.phone.replace(/\s+/g, "")}`} style={link}>Call {s.phone}</a></p>}
          {s.notes && <p style={{ margin: "2px 0 0", whiteSpace: "pre-wrap", ...muted }}>{s.notes}</p>}
        </div>
      ))}
    </div>
  );
}
