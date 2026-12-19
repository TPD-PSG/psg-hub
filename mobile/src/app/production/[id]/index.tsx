import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Card, Chip, Divider, Empty, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayLabel, dayRange, fromIso, timeLabel } from "@/lib/format";
import { budgetTone, pounds, showKey, type ShowHome } from "@/lib/pmShows";

// A show's home (stage 6): dates, venue and team, how the budget stands (and lines nearly spent or over),
// what's next on the schedule, the next production schedule, show reports (7m), crew and H&S, each opening its own screen.
export default function Show() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowHome>(showKey(id), `/api/staff-app/shows/${id}`);
  // A copy saved by an older version of the app (or for an old show with the same number) is ignored
  const d = s.data && Array.isArray(s.data.team) ? s.data : null;
  const go = (part: string) => router.push(`/production/${id}/${part}`);
  return (
    <>
      <BackHeader title={d?.name ?? "Show"} />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            <Card>
              <H2>{d.name}</H2>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Chip tone={d.status === "in-production" ? "ok" : "plain"}>{d.statusLabel}</Chip>
                {d.isTour && <Chip>Tour</Chip>}
              </View>
              <T>{[d.start && d.end ? dayRange(d.start, d.end) : "No dates yet", d.venue].filter(Boolean).join(" · ")}</T>
              {d.team.length > 0 && <T small muted>Team: {d.team.join(", ")}</T>}
            </Card>

            {d.budget && (
              <>
                <Label>Budget</Label>
                <Card>
                  <Row icon="pie-chart" title={d.budget.allocation ? `${pounds(d.budget.net)} of ${pounds(d.budget.allocation)}${d.budget.pct != null ? ` (${d.budget.pct}%)` : ""}` : "No budget lines yet"}
                    sub="Net cost against the allocation"
                    right={<Chip tone={budgetTone(d.budget)}>{d.budget.words}</Chip>} onPress={() => go("budget")} />
                  {d.budget.warnings.map((w) => (
                    <T key={w.label} small danger={w.level === 100}>{w.level === 100 ? "Over" : "Nearly spent"}: {w.label}</T>
                  ))}
                </Card>
              </>
            )}

            <Label>Schedule</Label>
            <Card>
              {d.schedule.length === 0 ? <T muted>Nothing coming up on the schedule.</T> : d.schedule.map((e) => (
                <T key={e.id}>{dayLabel(e.startAt)} {timeLabel(e.startAt)}  {e.title}{e.location ? ` · ${e.location}` : ""}</T>
              ))}
              {d.schedules && (
                <>
                  <Divider />
                  <T small muted>{d.schedules.next
                    ? `Next production schedule: ${d.schedules.next.name}, ${dayLabel(fromIso(d.schedules.next.date))} · V${d.schedules.next.version} ${d.schedules.next.changed ? "changed since it was sent" : d.schedules.next.sent ? "sent" : "not sent yet"}`
                    : d.schedules.count ? "No production schedule days coming up" : "No production schedules yet"}</T>
                </>
              )}
              <Row icon="calendar" title={d.schedules ? "Schedule and production schedules" : "Schedule"} onPress={() => go("schedule")} />
            </Card>

            {d.reports && (
              <>
                <Label>Show reports</Label>
                <Card>
                  <Row icon="file-text" title={d.reports.count ? `${d.reports.count} show report${d.reports.count === 1 ? "" : "s"}` : "Show reports"}
                    sub={d.reports.latest ? `Latest: ${[d.reports.latest.number != null ? `#${d.reports.latest.number}` : null, d.reports.latest.date ? dayLabel(fromIso(d.reports.latest.date)) : null].filter(Boolean).join(" · ")}` : "None yet"}
                    right={d.reports.latest?.flags ? <Chip tone="warn">{`${d.reports.latest.flags} flagged`}</Chip> : null} onPress={() => go("reports")} />
                </Card>
              </>
            )}

            {(d.crew || d.hs) && <Label>Crew and H&amp;S</Label>}
            {(d.crew || d.hs) && (
              <Card>
                {d.crew && (
                  <Row icon="users" title="Crew" sub={`${d.crew.people} on the crew list · ${d.crew.bookings} crew booking${d.crew.bookings === 1 ? "" : "s"}`}
                    right={d.crew.asks ? <Chip tone="warn">{`${d.crew.asks} to answer`}</Chip> : null} onPress={() => go("crew")} />
                )}
                {d.hs && (
                  <Row icon="shield" title="H&S" sub={d.hs.toSign ? `${d.hs.toSign} document${d.hs.toSign === 1 ? "" : "s"} crew read and sign` : "Toolbox talk and documents"}
                    right={d.hs.waiting ? <Chip tone="warn">{`${d.hs.waiting} not signed`}</Chip> : null} onPress={() => go("hs")} />
                )}
              </Card>
            )}
            <Label>Company kit</Label>
            <Card>
              <Row icon="hard-drive" title="Company kit out" sub="Scan laptops, radios and tools out to this show, and back at the get-out" onPress={() => router.push(`/assets/out?show=${id}`)} />
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
