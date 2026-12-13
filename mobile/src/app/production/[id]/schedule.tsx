import { useCallback } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Card, Chip, Empty, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso, isoDay, timeLabel, whenLabel } from "@/lib/format";
import { showKey, type EventRow, type ShowSchedule } from "@/lib/pmShows";

// A show's schedule and production schedules (stage 6; production schedules replaced call sheets 13 Dec):
// the production schedules with whether each has gone out (or changed since), then the schedule by day.
const byDay = (events: EventRow[]) => {
  const m = new Map<string, EventRow[]>();
  for (const e of events) {
    const k = isoDay(new Date(e.startAt));
    m.set(k, [...(m.get(k) ?? []), e]);
  }
  return [...m.entries()];
};

export default function Schedule() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowSchedule>(showKey(id, "schedule"), `/api/staff-app/shows/${id}/schedule`);
  const again = s.refresh;
  useFocusEffect(useCallback(() => { again(); }, [again])); // back from sending a schedule
  const d = s.data;
  const today = isoDay(new Date());

  return (
    <>
      <BackHeader title="Schedule" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            {d.schedulesShown && (
              <>
                <Label>Production schedules</Label>
                <Card>
                  {!d.schedules?.length ? <T muted>No production schedules yet.</T> : d.schedules.map((c) => (
                    <Row key={c.id} icon="clipboard" title={c.name}
                      sub={[c.venue, c.first ? (c.last && c.last !== c.first ? `${dayLabel(fromIso(c.first))} to ${dayLabel(fromIso(c.last))}` : dayLabel(fromIso(c.first))) : "No days yet", `V${c.version}`, c.lastSend ? `sent ${whenLabel(c.lastSend.at)} to ${c.lastSend.count}` : null].filter(Boolean).join(" · ")}
                      right={<Chip tone={c.changed ? "warn" : c.sentAt ? "ok" : "plain"}>{c.changed ? "Changed since sent" : c.sentAt ? "Sent" : "Not sent"}</Chip>}
                      onPress={() => router.push(`/production/${id}/prod-schedule/${c.id}`)} />
                  ))}
                  <T small muted>Make and change production schedules on the Hub website. Here you can read them day by day and send them.</T>
                </Card>
              </>
            )}
            <Label>Schedule</Label>
            {d.events.length === 0 ? <Card><Empty>Nothing on the schedule from last week on.</Empty></Card> : byDay(d.events).map(([day, list]) => (
              <Card key={day}>
                <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                  <T bold>{dayLabel(fromIso(day))}</T>
                  {day === today && <Chip tone="ok">Today</Chip>}
                </View>
                {list.map((e) => (
                  <View key={e.id} style={{ gap: 1 }}>
                    <T>{timeLabel(e.startAt)}–{timeLabel(e.endAt)}  {e.title}</T>
                    {(e.location || e.notes) && <T small muted>{[e.location, e.notes].filter(Boolean).join(" · ")}</T>}
                  </View>
                ))}
              </Card>
            ))}
          </>
        )}
      </Body>
    </>
  );
}
