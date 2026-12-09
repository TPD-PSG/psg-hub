import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { openHubFile } from "@/lib/staff";
import { formWith, pickPhoto } from "@/lib/photo";
import { theme } from "@/lib/theme";
import { day } from "@/lib/crew";
import { dept, INDUCTION_LABEL, inductionTone, q, spaceOf, type MyWork, type SafetyView } from "@/lib/tws";

// A piece (stage 8): what to make, the current drawings, the machines it needs (and whether you're inducted),
// each department's checklist, problems and questions, the build's snags, and Mark done. Needs a signal to
// change anything; what you've seen is saved.
type Work = { id: number; department: string; status: string; checks: { id: number; text: string; done: boolean }[]; completeWhy: string | null };
type Issue = { id: number; department: string; kind: string; text: string; status: string; answer: string | null; raisedBy: string | null };
type Pieces = { departments: { key: string; label: string }[]; pieces: { id: number; label: string; work: Work[]; issues: Issue[] }[] };

const WORK_LABEL: Record<string, string> = { todo: "To do", on: "On it", checks: "Being checked", done: "Done" };

function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}

export default function Part() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const slug = spaceOf(me);
  const work = useSaved<MyWork>("tws-work", slug ? `/api/spaces/${slug}/my-work` : null);
  const safety = useSaved<SafetyView>("tws-safety", `/api/staff-app/tws/safety${q(slug)}`);
  const part = work.data?.parts.find((p) => String(p.id) === id);
  const job = work.data?.jobs.find((j) => j.id === part?.jobId);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [snag, setSnag] = useState("");
  const [ask, setAsk] = useState<{ department: string; kind: "problem" | "question"; text: string } | null>(null);

  const jobId = part?.jobId;
  const build = useSaved<Pieces>(`tws-pieces-build-${jobId}`, jobId ? `/api/build-pieces/${jobId}?stage=build` : null);
  const scenic = useSaved<Pieces>(`tws-pieces-scenic-${jobId}`, jobId ? `/api/build-pieces/${jobId}?stage=scenic` : null);
  const pieces = { build: build.data, scenic: scenic.data };
  const loadPieces = () => Promise.all([build.refresh(), scenic.refresh()]);

  const act = async (key: string, fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(key); setError(null);
    try { await fn(); after?.(); await Promise.all([work.refresh(), loadPieces()]); }
    catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  if (!part) return (<><BackHeader title="Piece" /><Body><Card><Empty>{work.data ? "That piece isn't on your list any more." : "Loading…"}</Empty></Card></Body></>);

  const mine = [pieces.build, pieces.scenic].flatMap((v) => v?.pieces.filter((p) => p.id === part.id) ?? []);
  const deptWork = mine.flatMap((p) => p.work);
  const issues = mine.flatMap((p) => p.issues);
  const depts = [...new Set([...deptWork.map((w) => w.department), ...(pieces.build?.departments ?? []).map((d) => d.key)])];
  const machineRow = (mId: number) => safety.data?.inductions.find((r) => r.id === mId) ?? null;

  return (
    <>
      <BackHeader title="Piece" />
      <Body refreshing={work.loading} onRefresh={() => { work.refresh(); loadPieces(); }}>
        <Card>
          <H2>{part.label}</H2>
          <T muted>{[job?.title, job?.forProduction?.name].filter(Boolean).join(" · ")}</T>
          <T small muted>{[part.labourType?.name, part.startDate ? `${day(part.startDate)}${part.days > 1 ? `, ${part.days} days` : ""}` : "Not planned yet", part.hours ? `${part.hours} h` : null].filter(Boolean).join(" · ")}</T>
          {part.done ? <Chip tone="ok">Done</Chip> : null}
        </Card>
        {error && <ErrorText>{error}</ErrorText>}

        <Label>Drawings</Label>
        <Card>
          {!job || job.drawings.length + job.files.length === 0 ? <Empty>No drawings on this build yet.</Empty> : [
            ...job.drawings.map((d) => ({ key: `d${d.id}`, title: `${d.number ? `${d.number} ` : ""}${d.title}`, sub: `Rev ${d.rev} · ${d.status === "approved" ? "approved" : d.status.replace(/_/g, " ")}`, url: d.url, name: d.fileName })),
            ...job.files.map((f) => ({ key: `f${f.id}`, title: f.caption ?? f.name, sub: f.kind === "modelbox" ? "Model box" : "Design", url: f.url, name: f.name })),
          ].map((x, i) => (
            <Wrap key={x.key} first={i === 0}>
              <Row icon="file" title={x.title} sub={x.sub} onPress={() => act(x.key, () => openHubFile(x.url, x.key, x.name))} />
            </Wrap>
          ))}
        </Card>

        {(part.materials.length > 0 || part.machines.length > 0) && (
          <>
            <Label>Materials and machines</Label>
            <Card>
              {part.materials.map((m, i) => (
                <Wrap key={`m${m.id}`} first={i === 0}><Row icon="package" title={m.description} sub={[m.quantity, m.unit].filter((x) => x != null).join(" ") || null} /></Wrap>
              ))}
              {part.machines.map((m, i) => {
                const r = machineRow(m.id);
                return (
                  <Wrap key={`k${m.id}`} first={i === 0 && part.materials.length === 0}>
                    <Row icon="settings" title={m.name} sub={r?.outOfUse ? `Out of use: ${r.outOfUse}` : r?.trainers.length && r.induction !== "valid" ? `Trainers: ${r.trainers.join(", ")}` : null}
                      right={r?.induction ? <Chip tone={inductionTone(r.induction)}>{INDUCTION_LABEL[r.induction]}</Chip> : undefined} />
                  </Wrap>
                );
              })}
            </Card>
          </>
        )}

        {deptWork.length > 0 && <Label>Checks</Label>}
        {deptWork.map((w) => (
          <Card key={w.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <T bold>{dept(w.department)}</T>
              <Chip tone={w.status === "done" ? "ok" : w.status === "checks" ? "warn" : "plain"}>{WORK_LABEL[w.status] ?? w.status}</Chip>
            </View>
            {w.checks.length === 0 ? <T small muted>No checklist for this one.</T> : w.checks.map((c) => (
              <Pressable key={c.id} disabled={!!busy} onPress={() => act(`c${c.id}`, () => api(`/api/piece-checks/${c.id}`, { method: "PATCH", json: { done: !c.done } }))}
                style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6 }} accessibilityRole="checkbox" accessibilityState={{ checked: c.done }}>
                <Feather name={c.done ? "check-square" : "square"} size={20} color={c.done ? theme.primary : theme.muted} />
                <T style={{ flex: 1 }}>{c.text}</T>
              </Pressable>
            ))}
            {w.status !== "done" && (w.completeWhy ? <T small muted>{w.completeWhy}</T>
              : <Button kind="secondary" icon="check" label={`${dept(w.department)} done`} busy={busy === `w${w.id}`} onPress={() => act(`w${w.id}`, () => api(`/api/piece-work/${w.id}`, { method: "PATCH", json: { action: "complete" } }))} />)}
          </Card>
        ))}

        <Label>Problems and questions</Label>
        <Card>
          {issues.length === 0 && !ask && <Empty>None raised on this piece.</Empty>}
          {issues.map((x, i) => (
            <Wrap key={x.id} first={i === 0}>
              <Row icon={x.kind === "problem" ? "alert-triangle" : "help-circle"} title={x.text} sub={`${dept(x.department)}${x.raisedBy ? ` · ${x.raisedBy}` : ""}${x.answer ? ` · Answer: ${x.answer}` : ""}`}
                right={<Chip tone={x.status === "open" ? "warn" : "ok"}>{x.status === "open" ? "Open" : "Answered"}</Chip>} />
            </Wrap>
          ))}
          {ask ? (
            <>
              <Segments value={ask.kind} onChange={(k) => setAsk({ ...ask, kind: k })} options={[{ value: "problem", label: "Problem" }, { value: "question", label: "Question" }]} />
              {depts.length > 1 && <Segments value={ask.department} onChange={(d) => setAsk({ ...ask, department: d })} options={depts.map((d) => ({ value: d, label: dept(d) }))} />}
              <Field label={ask.kind === "problem" ? "What's wrong" : "Your question"} multiline value={ask.text} onChangeText={(t) => setAsk({ ...ask, text: t })} />
              <T small muted>It goes to the {dept(ask.department)} lead, or the build&apos;s PM if there isn&apos;t one.</T>
              <Button label="Send" icon="send" busy={busy === "ask"} disabled={!ask.text.trim()} onPress={() => act("ask", () => api(`/api/parts/${part.id}/issues`, { json: ask }), () => setAsk(null))} />
              <Button kind="secondary" label="Cancel" onPress={() => setAsk(null)} />
            </>
          ) : depts.length > 0 && <Button kind="secondary" icon="alert-triangle" label="Report a problem or ask" onPress={() => setAsk({ department: depts[0], kind: "problem", text: "" })} />}
        </Card>

        <Label>Snags on the build</Label>
        <Card>
          {(job?.checks ?? []).length === 0 && <Empty>No snags.</Empty>}
          {(job?.checks ?? []).map((c) => (
            <Pressable key={c.id} disabled={!!busy} onPress={() => act(`s${c.id}`, () => api(`/api/spaces/${slug}/my-work/snags/${c.id}`, { method: "PATCH", json: { done: !c.done } }))}
              style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6 }} accessibilityRole="checkbox" accessibilityState={{ checked: c.done }}>
              <Feather name={c.done ? "check-square" : "square"} size={20} color={c.done ? theme.primary : theme.muted} />
              <T style={{ flex: 1 }}>{c.text}</T>
            </Pressable>
          ))}
          <Field label="Add a snag" value={snag} onChangeText={setSnag} />
          <Button kind="secondary" label="Add it" busy={busy === "snag"} disabled={!snag.trim()} onPress={() => act("snag", () => api(`/api/spaces/${slug}/my-work/jobs/${part.jobId}/snags`, { json: { text: snag.trim() } }), () => setSnag(""))} />
        </Card>

        <Button kind="secondary" icon="camera" label="Add a build photo" busy={busy === "photo"} onPress={async () => {
          const p = await pickPhoto();
          if (p) act("photo", () => api(`/api/spaces/${slug}/my-work/jobs/${part.jobId}/photos`, { form: formWith({ caption: part.label }, p, "photos") }));
        }} />
        {part.userId === me.id && (part.done
          ? <Button kind="secondary" label="Not done after all" busy={busy === "done"} onPress={() => act("done", () => api(`/api/spaces/${slug}/my-work/parts/${part.id}`, { method: "PATCH", json: { done: false } }))} />
          : <Button icon="check-circle" label="Mark done" busy={busy === "done"} onPress={() => act("done", () => api(`/api/spaces/${slug}/my-work/parts/${part.id}`, { method: "PATCH", json: { done: true } }))} />)}
      </Body>
    </>
  );
}
