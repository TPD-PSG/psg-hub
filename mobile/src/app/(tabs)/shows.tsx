import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { TabHeader, Body, Card, Chip, Empty, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayRange } from "@/lib/format";
import { budgetTone, type ShowRow, type ShowsList } from "@/lib/pmShows";

// Shows (stage 6): the shows you can see, in production first, each with how its budget stands and what's
// next. "Mine" is the shows you're on the team of.
const GROUPS = [
  { key: "in-production", label: "In production" },
  { key: "planning", label: "Planning" },
  { key: "closed", label: "Closed" },
];

function ShowItem({ x }: { x: ShowRow }) {
  const when = x.start && x.end ? dayRange(x.start, x.end) : x.start ? `From ${dayRange(x.start, x.start)}` : "No dates yet";
  return (
    <Row icon="film" title={x.name} sub={[when, x.venue].filter(Boolean).join(" · ")}
      right={x.budget ? <Chip tone={budgetTone(x.budget)}>{x.budget.words}</Chip> : null}
      onPress={() => router.push(`/production/${x.id}`)} />
  );
}

export default function Shows() {
  const s = useSaved<ShowsList>("pm-shows", "/api/staff-app/shows");
  const [only, setOnly] = useState<"mine" | "all" | null>(null);
  const d = s.data;
  const hasMine = !!d?.shows.some((x) => x.mine);
  const view = only ?? (hasMine ? "mine" : "all");
  const list = (d?.shows ?? []).filter((x) => view === "all" || x.mine);
  return (
    <>
      <TabHeader title="Shows" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {hasMine && <Segments value={view} onChange={setOnly} options={[{ value: "mine", label: "My shows" }, { value: "all", label: "All I can see" }]} />}
        {!d ? <Card><Empty>Loading…</Empty></Card> : list.length === 0 ? <Card><Empty>No shows to show. Shows you&apos;re on the team of show here.</Empty></Card> : GROUPS.map((g) => {
          const rows = list.filter((x) => (g.key === "planning" ? x.status !== "in-production" && x.status !== "closed" : x.status === g.key));
          if (!rows.length) return null;
          return (
            <View key={g.key} style={{ gap: 8 }}>
              <Label>{g.label}</Label>
              <Card>{rows.map((x) => <ShowItem key={x.id} x={x} />)}</Card>
            </View>
          );
        })}
        {d && !d.budget && <T small muted>Your login doesn&apos;t see budgets, so they&apos;re left off.</T>}
      </Body>
    </>
  );
}
