// Events stage 1.2 (19 Dec 2026): on a production that is also an event ("Production managed by PSG"
// ticked in Events), the mock-up's "Linked to an event" box: who set it up, when production management was
// turned on, what is shared, and a way back to the event for people with Events.
import Link from "next/link";

const SHARED: [string, string][] = [
  ["Schedule", "One schedule, edited from either side"],
  ["Crew", "Booked once, shows on both"],
  ["Contacts", "Same contact sheet"],
  ["Budget", "Event budget lines; the PM fee is its own line"],
  ["Health and safety", "RAs and sign-off pack shared"],
  ["Haulage", "Night Run bookings shared"],
  ["Client funds, contract, income, guests", "Stay in Events"],
];

export default function LinkedEventBanner({ eventId, setUpBy, pmOnAt, canOpen }: { eventId: number; setUpBy: string | null; pmOnAt: Date | null; canOpen: boolean }) {
  const on = pmOnAt ? pmOnAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" }) : null;
  return (
    <aside aria-label="Linked to an event" className="mb-4 px-4 py-3 text-sm flex flex-col gap-2" style={{ border: "1px solid var(--psg-border, var(--nl-border))", borderLeft: "4px solid var(--psg-accent, var(--nl-accent))" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <strong>Linked to an event</strong>
        <span>{[setUpBy ? `Set up in Events by ${setUpBy}.` : "Set up in Events.", on ? `Production management turned on ${on}.` : null].filter(Boolean).join(" ")}</span>
        {canOpen && <Link href={`/events/${eventId}`} className="ml-auto font-semibold underline">Open the event</Link>}
      </div>
      <details>
        <summary style={{ cursor: "pointer" }}>What&apos;s shared with the event</summary>
        <table className="mt-2 w-full" style={{ borderCollapse: "collapse" }}>
          <tbody>
            {SHARED.map(([what, how], i) => (
              <tr key={what} style={{ borderTop: "1px solid var(--psg-border, var(--nl-border))" }}>
                <td className="py-1 pr-3">{what}</td><td className="py-1 pr-3">{how}</td><td className="py-1">{i === SHARED.length - 1 ? "Events only" : "In sync"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </aside>
  );
}
