import { useState, type ReactNode } from "react";
import { router } from "expo-router";
import { Button, Card, Chip, Divider, Empty, Label, Row, SavedLine, T } from "./ui";
import { useMe, useSaved } from "@/lib/session";
import { INDUCTION_LABEL, partWhen, q, sinceLabel, spaceOf, type ClockView, type MyWork, type SafetyView } from "@/lib/tws";
import { todayIso } from "@/lib/crew";
import { timeLabel } from "@/lib/format";

// Today in TWS Hub (stage 8): clocked in or not, your work today, and refreshers or checks due.
// Saved for no signal.
export function TwsToday() {
  const me = useMe();
  const slug = spaceOf(me);
  const clock = useSaved<ClockView>("tws-clock", `/api/staff-app/tws/clock${q(slug)}`);
  const work = useSaved<MyWork>("tws-work", slug ? `/api/spaces/${slug}/my-work` : null);
  const safety = useSaved<SafetyView>("tws-safety", `/api/staff-app/tws/safety${q(slug)}`);
  const [now] = useState(() => Date.now());
  const today = todayIso();
  const c = clock.data;
  const parts = (work.data?.parts ?? []).filter((p) => partWhen(p, today) === "today");
  const jobTitle = (id: number) => work.data?.jobs.find((j) => j.id === id)?.title ?? "";
  const due = [...(safety.data?.inductions ?? []).filter((r) => r.induction === "due" || r.induction === "expired"), ...(safety.data?.checks ?? []).filter((r) => r.check?.state === "due" && r.canCheck)];

  if (clock.error && !c) return (<Card><Empty>{clock.error}</Empty></Card>);
  return (
    <>
      <SavedLine online={clock.online} savedAt={clock.savedAt} error={clock.error} />
      <Card>
        {!c ? <Empty>Loading…</Empty> : c.on ? (
          <>
            <T bold>Clocked in on {c.on.build}</T>
            <T small muted>Since {timeLabel(c.on.since)} · {sinceLabel(c.on.since, now)}</T>
            <Button kind="secondary" icon="log-out" label="Clock out or switch build" onPress={() => router.push("/tws/clock")} />
          </>
        ) : (
          <>
            <T bold>Not clocked in</T>
            <T small muted>{c.whosIn.length ? `${c.whosIn.length} in the workshop now` : "Nobody's clocked in yet"}</T>
            <Button icon="log-in" label="Clock in" onPress={() => router.push("/tws/clock")} />
          </>
        )}
      </Card>
      <Label>Your work today</Label>
      <Card>
        {!work.data ? <Empty>Loading…</Empty> : parts.length === 0 ? <Empty>Nothing planned for you today. Your pieces show here when they&apos;re planned.</Empty> : parts.map((p, i) => (
          <View2 key={p.id} first={i === 0}>
            <Row icon="tool" title={p.label} sub={`${jobTitle(p.jobId)}${p.labourType ? ` · ${p.labourType.name}` : ""}`} right={p.done ? <Chip tone="ok">Done</Chip> : undefined} onPress={() => router.push(`/tws/part/${p.id}`)} />
          </View2>
        ))}
      </Card>
      {due.length > 0 && (
        <>
          <Label>Due</Label>
          <Card>
            {due.map((r, i) => (
              <View2 key={`${r.id}-${i}`} first={i === 0}>
                <Row icon="shield" title={r.name} sub={r.check?.state === "due" && r.canCheck ? "Pre-use check due" : INDUCTION_LABEL[r.induction ?? "none"]} onPress={() => router.push(r.check?.state === "due" && r.canCheck ? `/tws/check/${r.id}` : "/tws/safety")} />
              </View2>
            ))}
          </Card>
        </>
      )}
    </>
  );
}

function View2({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}
