import { useState } from "react";
import { router } from "expo-router";
import { TabHeader, Body, Card, Chip, Divider, Empty, Row, SavedLine, Segments } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { q, spaceOf, type BuildRow, type BuildsList } from "@/lib/tws";
import { day } from "@/lib/crew";

// Builds (stage 8): live, quotes and delivered, with where each one is in its 11 stages. Staff see every
// build in the workshop; freelancers, the ones they're on. No money. Saved for no signal.
type G = "live" | "quotes" | "delivered";

export default function Builds() {
  const me = useMe();
  const s = useSaved<BuildsList>("tws-builds", `/api/staff-app/tws/builds${q(spaceOf(me))}`);
  const [g, setG] = useState<G>("live");
  const rows = s.data?.[g] ?? [];
  return (
    <>
      <TabHeader title="Builds" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Segments value={g} onChange={setG} options={[{ value: "live", label: `Live${s.data ? ` (${s.data.live.length})` : ""}` }, { value: "quotes", label: "Quotes" }, { value: "delivered", label: "Delivered" }]} />
        <Card>
          {!s.data ? <Empty>{s.error ?? "Loading…"}</Empty> : rows.length === 0 ? <Empty>No builds here.</Empty> : rows.map((b, i) => <BuildLine key={b.id} b={b} first={i === 0} />)}
        </Card>
      </Body>
    </>
  );
}

function BuildLine({ b, first }: { b: BuildRow; first: boolean }) {
  const sub = [`${b.number} · ${b.stageLabel} (${b.stagesDone}/11)`, b.dueOut ? `out ${day(b.dueOut)}` : null, b.pieces ? `${b.piecesDone}/${b.pieces} pieces` : null].filter(Boolean).join(" · ");
  return (
    <>
      {!first && <Divider />}
      <Row icon="layers" title={b.show ? `${b.title} · ${b.show}` : b.title} sub={sub} onPress={() => router.push(`/tws/build/${b.id}`)}
        right={b.openIssues ? <Chip tone="warn">{`${b.openIssues} issue${b.openIssues === 1 ? "" : "s"}`}</Chip> : undefined} />
    </>
  );
}
