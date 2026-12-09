import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, H2, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso, isoDay } from "@/lib/format";
import type { Week as Data, WeekItem } from "@/lib/staff";

// My week (stage 5): Monday to Sunday, what you're down for: shows, crew places, your crew bookings as
// PM, your leave, tasks due and bank holidays. Earlier and later weeks too. Saved for no signal.
const KIND: Record<WeekItem["kind"], string> = { show: "Show", crew: "Crew place", booking: "Your crew booking", leave: "Leave", task: "Task due", bank: "Bank holiday" };
const shift = (iso: string, n: number) => { const d = fromIso(iso); d.setDate(d.getDate() + n); return isoDay(d); };

export default function Week() {
  const [from, setFrom] = useState<string | null>(null);
  const s = useSaved<Data>(`staff-week-${from ?? "now"}`, `/api/staff-app/week${from ? `?from=${from}` : ""}`);
  const d = s.data;
  return (
    <>
      <BackHeader title="My week" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {d && (
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="secondary" icon="chevron-left" label="Earlier" onPress={() => setFrom(shift(d.monday, -7))} /></View>
            {from && <View style={{ flex: 1 }}><Button kind="secondary" label="This week" onPress={() => setFrom(null)} /></View>}
            <View style={{ flex: 1 }}><Button kind="secondary" icon="chevron-right" label="Later" onPress={() => setFrom(shift(d.monday, 7))} /></View>
          </View>
        )}
        {!d ? <Card><Empty>Loading…</Empty></Card> : d.days.map((day) => (
          <Card key={day.date}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <H2>{dayLabel(fromIso(day.date))}</H2>
              {day.date === d.today && <Chip tone="ok">Today</Chip>}
            </View>
            {day.items.length === 0 ? <T small muted>Nothing in the Hub</T> : day.items.map((it, i) => (
              <View key={i}>
                {i > 0 && <Divider />}
                <Row title={it.label} sub={[KIND[it.kind], it.sub, it.pending ? "Waiting for an answer" : null].filter(Boolean).join(" · ")}
                  onPress={it.planId != null ? () => router.push(`/booking/${it.planId}`) : it.taskId != null ? () => router.push("/tasks") : undefined} />
              </View>
            ))}
          </Card>
        ))}
      </Body>
    </>
  );
}
