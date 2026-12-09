import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { dept, q, spaceOf, type BuildView } from "@/lib/tws";
import { day } from "@/lib/crew";
import { timeLabel } from "@/lib/format";

// A build (stage 8): its 11 stages (staff start and complete them, with the same rules as the website),
// who's on it by department, and who's clocked in on it now. Links to samples, loading and staffing.
function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}

export default function Build() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<BuildView>(`tws-build-${id}`, `/api/staff-app/tws/builds/${id}${q(slug)}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const b = s.data;

  const stage = async (key: string, action: "start" | "complete") => {
    setBusy(`${key}-${action}`); setError(null);
    try { await api(`/api/jobs/${id}/stages`, { json: { stage: key, action } }); await s.refresh(); }
    catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Build" />
      <Body refreshing={s.loading && !!b} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!b ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <H2>{b.title}</H2>
              <T muted>{[b.number, b.show, b.dueOut ? `out ${day(b.dueOut)}` : null].filter(Boolean).join(" · ")}</T>
              <T small muted>{`${b.stageLabel} · ${b.stagesDone} of 11 stages done${b.pieces ? ` · ${b.piecesDone}/${b.pieces} pieces` : ""}${b.openIssues ? ` · ${b.openIssues} open issue${b.openIssues === 1 ? "" : "s"}` : ""}`}</T>
            </Card>
            {error && <ErrorText>{error}</ErrorText>}
            <Label>Stages</Label>
            <Card>
              {b.stages.map((x, i) => (
                <Wrap key={x.stage} first={i === 0}>
                  <Row icon={x.status === "done" ? "check-circle" : x.status === "open" ? "play-circle" : "circle"} title={`${i + 1}. ${x.label}`}
                    sub={x.status === "done" ? `Done${x.completedBy ? ` by ${x.completedBy}` : ""}` : x.status === "open" ? (x.completeWhy ?? "On now") : x.why}
                    right={<Chip tone={x.status === "done" ? "ok" : x.status === "open" ? "warn" : "plain"}>{x.status === "done" ? "Done" : x.status === "open" ? "On" : "To do"}</Chip>} />
                  {b.me.staff && x.status === "open" && !x.completeWhy && <Button kind="secondary" label={`Complete ${x.label}`} busy={busy === `${x.stage}-complete`} onPress={() => stage(x.stage, "complete")} />}
                  {b.me.staff && x.status === "todo" && x.canStart && <Button kind="secondary" label={`Start ${x.label}`} busy={busy === `${x.stage}-start`} onPress={() => stage(x.stage, "start")} />}
                </Wrap>
              ))}
            </Card>
            <Card>
              <Row icon="droplet" title="Scenic samples" sub="Rounds, the designer's answers, add photos" onPress={() => router.push(`/tws/samples/${b.id}`)} />
              <Divider />
              <Row icon="truck" title="Loading" sub="What's packaged, where it goes, mark loaded" onPress={() => router.push(`/tws/loading/${b.id}`)} />
              {b.me.staff && (<><Divider /><Row icon="users" title="Staffing" sub="People by department, send offers" onPress={() => router.push(`/tws/staffing/${b.id}`)} /></>)}
            </Card>
            <Label>{`In now (${b.whosIn.length})`}</Label>
            <Card>
              {b.whosIn.length === 0 ? <Empty>Nobody&apos;s clocked in on this build.</Empty> : b.whosIn.map((w, i) => (
                <Wrap key={`${w.name}-${i}`} first={i === 0}><Row icon="user" title={w.name} sub={`Since ${timeLabel(w.since)}`} /></Wrap>
              ))}
            </Card>
            <Label>Who&apos;s on it</Label>
            <Card>
              {b.staffing.length === 0 ? <Empty>Nobody booked yet.</Empty> : b.staffing.map((p, i) => (
                <Wrap key={p.id} first={i === 0}>
                  <View>
                    <Row icon="user" title={p.name} sub={`${dept(p.department)}${p.head ? " lead" : ""}${p.from ? ` · ${day(p.from)}${p.to && p.to !== p.from ? ` to ${day(p.to)}` : ""}` : ""}`}
                      right={<Chip tone={p.status === "booked" ? "ok" : "plain"}>{p.status === "booked" ? "Booked" : p.status === "pencil" ? "Pencil" : "Asked"}</Chip>} />
                  </View>
                </Wrap>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
