import { router } from "expo-router";
import { TabHeader, Body, Card, Chip, Empty, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayRange } from "@/lib/format";
import { PLAN_LABEL, type Bookings } from "@/lib/staff";

// Crew (stage 5): today's crew on your bookings (who's clocked in), then your crew bookings on now or
// coming, with places to fill and new answers. Bookings are yours when you're the PM (or made it).
export default function Crew() {
  const s = useSaved<Bookings>("staff-bookings", "/api/staff-app/bookings");
  const d = s.data;
  return (
    <>
      <TabHeader title="Crew" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {(d?.todayCrew.length ?? 0) > 0 && (
          <>
            <Label>Today</Label>
            <Card>
              {d!.todayCrew.map((c) => (
                <Row key={c.planId} icon="users" title={c.name} sub={`${c.people} on today · ${c.clockedIn} clocked in${c.clockedOut ? ` · ${c.clockedOut} finished` : ""}`} onPress={() => router.push(`/booking/${c.planId}`)} />
              ))}
            </Card>
          </>
        )}
        <Label>Your crew bookings</Label>
        <Card>
          {!d ? <Empty>Loading…</Empty> : d.bookings.length === 0 ? <Empty>No crew bookings of yours on now or coming. Bookings where you&apos;re the PM show here.</Empty> : d.bookings.map((b) => (
            <Row key={b.id} icon="briefcase" title={b.name}
              sub={[b.first && b.last ? dayRange(b.first, b.last) : "No dates yet", b.where, PLAN_LABEL[b.status] ?? b.status].filter(Boolean).join(" · ")}
              right={b.open || b.answers ? <Chip tone="warn">{[b.open ? `${b.open} to fill` : null, b.answers ? `${b.answers} new` : null].filter(Boolean).join(" · ")}</Chip> : null}
              onPress={() => router.push(`/booking/${b.id}`)} />
          ))}
        </Card>
        {d && !d.canEdit && <T small muted>Your login can see crew bookings but not change them. Ask an admin for the Crew area to pick and send people.</T>}
      </Body>
    </>
  );
}
