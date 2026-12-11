import { useCallback, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Card, Chip, Empty, H2, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day } from "@/lib/crew";
import { recBoardKey, type RecBoard } from "@/lib/rec";

// One job's applicants (stage 7m), as the Hub's board: in progress by stage (in the job's stage order),
// or the ones disqualified, withdrawn or hired. Tap someone to see them, move them on or score them.
export default function RecJob() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<RecBoard>(recBoardKey(id), `/api/staff-app/recruitment?job=${id}`);
  const { refresh } = s;
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) refresh(); seen.current = true; }, [refresh]));
  const [show, setShow] = useState<"active" | "out">("active");
  const b = s.data;
  const active = b?.applicants.filter((a) => a.status === "active") ?? [];
  const out = b?.applicants.filter((a) => a.status !== "active") ?? [];
  const open = (a: RecBoard["applicants"][number]) => router.push(`/recruit/applicant/${a.id}?job=${id}`);
  return (
    <>
      <BackHeader title={b?.job.title ?? "Job"} />
      <Body refreshing={s.loading && !!b} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!b ? <Card><Empty>{s.error ? "Can't load this job." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <H2>{b.job.title}</H2>
              <T muted>{[b.job.company, b.job.numberToHire > 1 ? `hiring ${b.job.numberToHire}` : null, b.job.closingDate ? `closes ${day(b.job.closingDate)}` : null].filter(Boolean).join(" · ")}</T>
            </Card>
            <Segments value={show} onChange={setShow} options={[{ value: "active", label: `In progress (${active.length})` }, { value: "out", label: `Others (${out.length})` }]} />
            {show === "active" ? (
              active.length === 0 ? <Card><Empty>No one in progress.</Empty></Card> : b.stages.filter((st) => active.some((a) => a.stage === st.key)).map((st) => (
                <Card key={st.key}>
                  <Label>{`${st.label} (${active.filter((a) => a.stage === st.key).length})`}</Label>
                  {active.filter((a) => a.stage === st.key).map((a) => (
                    <Row key={a.id} icon="user" title={a.name} sub={[a.source, `applied ${day(a.at)}`, a.cvId ? "CV" : null].filter(Boolean).join(" · ")} onPress={() => open(a)} />
                  ))}
                </Card>
              ))
            ) : out.length === 0 ? <Card><Empty>No one disqualified, withdrawn or hired.</Empty></Card> : (
              <Card>
                {out.map((a) => (
                  <Row key={a.id} icon="user" title={a.name} sub={[b.stages.find((st) => st.key === a.stage)?.label, a.reason].filter(Boolean).join(" · ")}
                    right={<Chip tone={a.status === "hired" ? "ok" : a.status === "disqualified" ? "danger" : "warn"}>{a.status === "hired" ? "Hired" : a.status === "disqualified" ? "Disqualified" : "Withdrawn"}</Chip>}
                    onPress={() => open(a)} />
                ))}
              </Card>
            )}
          </>
        )}
      </Body>
    </>
  );
}
