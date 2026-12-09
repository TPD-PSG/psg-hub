import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso, isoDay, timeLabel, whenLabel } from "@/lib/format";
import { showKey, type EventRow, type ShowSchedule } from "@/lib/pmShows";

// A show's schedule and call sheets (stage 6): the schedule by day from a week ago, then the call sheets with
// whether each has gone out (or changed since). Make a new sheet for a day: the Hub fills in who's booked.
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
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const again = s.refresh;
  useFocusEffect(useCallback(() => { again(); }, [again])); // back from sending a sheet
  const d = s.data;
  const today = isoDay(new Date());

  const make = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ id: number }>(`/api/productions/${id}/call-sheets`, { json: { date } });
      setDate("");
      router.push(`/production/${id}/callsheet/${r.id}`);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Schedule" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            {d.callSheetsShown && (
              <>
                <Label>Call sheets</Label>
                <Card>
                  {d.callSheets.length === 0 ? <T muted>No call sheets yet.</T> : d.callSheets.map((c) => (
                    <Row key={c.id} icon="clipboard" title={`${dayLabel(fromIso(c.date))}${c.title ? ` · ${c.title}` : ""}`}
                      sub={[`${c.people} ${c.people === 1 ? "person" : "people"}`, c.lastSend ? `sent ${whenLabel(c.lastSend.at)} to ${c.lastSend.count}` : null].filter(Boolean).join(" · ")}
                      right={<Chip tone={c.changed ? "warn" : c.sentAt ? "ok" : "plain"}>{c.changed ? "Changed since sent" : c.sentAt ? "Sent" : "Not sent"}</Chip>}
                      onPress={() => router.push(`/production/${id}/callsheet/${c.id}`)} />
                  ))}
                  <Divider />
                  <DateField label="New call sheet for" value={date} onChange={setDate} />
                  <ErrorText>{error}</ErrorText>
                  {!!date && <Button icon="plus" label="Make the call sheet" onPress={make} busy={busy} />}
                  <T small muted>It fills in the crew and PSG staff booked that day, and the venue. Change it on the website if you need to.</T>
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
