import { useState } from "react";
import { router } from "expo-router";
import { TabHeader, Body, Card, Chip, Divider, Empty, Row, SavedLine, Segments } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { partWhen, spaceOf, type MyPart, type MyWork } from "@/lib/tws";
import { day, todayIso } from "@/lib/crew";

// My work (stage 8): the pieces you're on across builds, today, the next 7 days, later and done. Tap one
// for its drawings, machines, checks and snags. Saved for no signal.
type When = "today" | "week" | "later" | "done";

export default function Work() {
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<MyWork>("tws-work", slug ? `/api/spaces/${slug}/my-work` : null);
  const [when, setWhen] = useState<When>("today");
  const today = todayIso();
  const parts = (s.data?.parts ?? []).filter((p) => partWhen(p, today) === when);
  const job = (p: MyPart) => s.data?.jobs.find((j) => j.id === p.jobId);
  const sub = (p: MyPart) => [job(p)?.title, p.labourType?.name, p.startDate ? `${day(p.startDate)}${p.days > 1 ? `, ${p.days} days` : ""}` : "Not planned yet"].filter(Boolean).join(" · ");
  return (
    <>
      <TabHeader title="My work" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        {!slug ? <Card><Empty>Your login isn&apos;t in a TWS workshop yet. Ask the workshop manager.</Empty></Card> : (
          <>
            <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
            <Segments value={when} onChange={setWhen} options={[{ value: "today", label: "Today" }, { value: "week", label: "Next 7 days" }, { value: "later", label: "Later" }, { value: "done", label: "Done" }]} />
            <Card>
              {!s.data ? <Empty>Loading…</Empty> : parts.length === 0 ? <Empty>{when === "done" ? "Nothing done in the last two weeks." : "Nothing here."}</Empty> : parts.map((p, i) => (
                <PartRow key={p.id} first={i === 0} p={p} sub={sub(p)} />
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}

function PartRow({ p, sub, first }: { p: MyPart; sub: string; first: boolean }) {
  const late = p.stages.some((x) => x.lateUntil);
  return (
    <>
      {!first && <Divider />}
      <Row icon="tool" title={p.label} sub={sub} onPress={() => router.push(`/tws/part/${p.id}`)}
        right={p.done ? <Chip tone="ok">Done</Chip> : late ? <Chip tone="warn">Running late</Chip> : p.pencilled ? <Chip>Pencil</Chip> : undefined} />
    </>
  );
}
