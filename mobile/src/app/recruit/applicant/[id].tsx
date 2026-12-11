import { useCallback, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { openHubFile } from "@/lib/staff";
import { theme as t } from "@/lib/theme";
import { day } from "@/lib/crew";
import { STATUS_TONE, recApplicantKey, recBoardKey, type Applicant, type Card as Scorecard, type RecBoard } from "@/lib/rec";

type Panel = "move" | "score" | "comment" | "team";
const FIVE = ["1", "2", "3", "4", "5"];

// 1 to 5 in one row (the shared Segments wraps five options onto two rows)
function Score({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <View style={{ flexDirection: "row", borderWidth: 1, borderColor: t.border }}>
      {FIVE.map((v) => {
        const on = v === value;
        return (
          <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityLabel={`${v} out of 5`} accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.primary : t.panel }}>
            <Text style={{ color: on ? t.onPrimary : t.text, fontWeight: on ? "700" : "500", fontSize: 15 }}>{v}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// One applicant (stage 7m): who they are, their CV and documents (open on the phone), answers, experience
// and interviews; then move them to another stage (saying first if that emails them), disqualify them
// (no email from the phone), score them for the stage they're at (you see others' scores once yours is in),
// comment, message the hiring team and tick tasks. Interviews and offers are set up on the Hub.
export default function RecApplicant() {
  const { id, job } = useLocalSearchParams<{ id: string; job?: string }>();
  const s = useSaved<Applicant>(recApplicantKey(id), `/api/recruitment/applicants/${id}`);
  const a = s.data;
  const jobId = job || (a ? String(a.job.id) : null);
  const board = useSaved<RecBoard>(recBoardKey(jobId ?? "none"), jobId ? `/api/staff-app/recruitment?job=${jobId}` : null);
  const { refresh } = s;
  const seen = useRef(false);
  useFocusEffect(useCallback(() => { if (seen.current) refresh(); seen.current = true; }, [refresh]));

  const [panel, setPanel] = useState<Panel>("move");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Move or disqualify
  const [to, setTo] = useState<string | null>(null);
  const [outReason, setOutReason] = useState<string | null>(null);
  const [disqualifying, setDisqualifying] = useState(false);
  // Scorecard
  const [ratings, setRatings] = useState<Record<string, string>>({});
  const [overall, setOverall] = useState<string>("");
  const [recommend, setRecommend] = useState<string>("");
  const [scoreNote, setScoreNote] = useState("");
  const [scoring, setScoring] = useState(false);
  // Comment and team message
  const [text, setText] = useState("");

  const run = async (json: Record<string, unknown>, path: string, message: string | ((r: Record<string, unknown>) => string)) => {
    setBusy(true); setError(null); setDone(null);
    try {
      const r = await api<Record<string, unknown>>(path, { json });
      setDone(typeof message === "string" ? message : message(r));
      await s.refresh();
      board.refresh();
      return true;
    } catch (e) { setError(errorText(e)); return false; }
    finally { setBusy(false); }
  };
  const act = (json: Record<string, unknown>, message: string | ((r: Record<string, unknown>) => string)) => run(json, `/api/recruitment/applicants/${id}/actions`, message);
  const onJob = (json: Record<string, unknown>, message: string) => run({ ...json, ids: [Number(id)] }, `/api/recruitment/jobs/${a!.job.id}/applicants`, message);

  const open = async (f: Applicant["files"][number]) => {
    setError(null);
    try { await openHubFile(`/api/recruitment/files/${f.id}`, `rec-${f.id}`, f.name); } catch (e) { setError(errorText(e)); }
  };

  const startScore = (mine: Scorecard | null) => {
    setRatings(Object.fromEntries((mine?.ratings ?? []).map((r) => [r.c, String(r.s)])));
    setOverall(mine ? String(mine.overall) : ""); setRecommend(mine?.recommend ?? ""); setScoreNote(mine?.note ?? "");
    setScoring(true);
  };
  const sendScore = async () => {
    if (!a) return;
    const missing = a.job.criteria.find((c) => !ratings[c]);
    if (missing) { setError(`Score "${missing}" from 1 to 5`); return; }
    if (!overall) { setError("Give an overall score"); return; }
    if (!recommend) { setError("Say whether you'd hire them"); return; }
    const ok = await act({ action: "score", stage: a.stage, ratings: a.job.criteria.map((c) => ({ c, s: Number(ratings[c]) })), overall: Number(overall), recommend, note: scoreNote.trim() || null }, "Scorecard saved.");
    if (ok) setScoring(false);
  };

  const b = board.data;
  const stages = a?.job.stages ?? [];
  const toLabel = to ? stages.find((x) => x.key === to)?.label ?? to : null;
  const here = a?.scores.find((x) => x.stage === a.stage) ?? null;

  return (
    <>
      <BackHeader title={a?.name ?? "Applicant"} />
      <Body refreshing={s.loading && !!a} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!a ? <Card><Empty>{s.error ? "Can't load this applicant." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <H2>{a.name}</H2>
              <T muted>{`${a.job.title} · ${a.job.company}`}</T>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                <Chip>{a.stageLabel}</Chip>
                {a.status !== "active" && <Chip tone={STATUS_TONE[a.status] ?? "plain"}>{a.statusLabel}</Chip>}
              </View>
              {a.reason && <T small muted>{`Why: ${a.reason}`}</T>}
              <T>{a.email}</T>
              {a.phone && <T>{a.phone}</T>}
              {a.address && <T small muted>{a.address}</T>}
              <T small muted>{`${a.source} · applied ${day(a.at)} · at this stage since ${day(a.stageAt)}`}</T>
              {a.portfolio && <T small>{`Portfolio: ${a.portfolio}`}</T>}
            </Card>

            {a.files.length > 0 && (
              <>
                <Label>CV and documents</Label>
                <Card>
                  {a.files.map((f) => (
                    <Row key={f.id} icon={f.kind === "cv" ? "file-text" : f.mime.startsWith("image/") ? "image" : "paperclip"}
                      title={f.kind === "cv" ? "CV" : f.kind === "work" ? "Their work" : "Document"} sub={f.name} onPress={() => open(f)} />
                  ))}
                </Card>
              </>
            )}

            {a.answers.length > 0 && (
              <>
                <Label>Their answers</Label>
                <Card>
                  {a.answers.map((x, i) => (
                    <View key={i} style={{ gap: 2 }}>
                      <T small muted>{x.q}</T>
                      <T>{x.a || "No answer"}</T>
                    </View>
                  ))}
                </Card>
              </>
            )}

            {a.experience.length > 0 && (
              <>
                <Label>Experience</Label>
                <Card>
                  {a.experience.map((x, i) => (
                    <View key={i} style={{ gap: 2 }}>
                      <T bold>{[x.role, x.company].filter(Boolean).join(", ")}</T>
                      {(x.from || x.to) && <T small muted>{[x.from, x.to || "now"].filter(Boolean).join(" to ")}</T>}
                      {x.note ? <T small>{x.note}</T> : null}
                    </View>
                  ))}
                </Card>
              </>
            )}

            {a.interviews.length > 0 && (
              <>
                <Label>Interviews</Label>
                <Card>
                  {a.interviews.map((x) => (
                    <View key={x.id} style={{ gap: 2 }}>
                      <T bold>{`${x.title} (${x.stage})`}</T>
                      <T small>{x.status === "booked" && x.line ? x.line : x.status === "cancelled" ? "Cancelled" : `Waiting for them to pick a time (${x.slots.length} offered)`}</T>
                      <T small muted>{[x.where, x.whereText, x.interviewers.filter(Boolean).join(", ")].filter(Boolean).join(" · ")}</T>
                    </View>
                  ))}
                </Card>
              </>
            )}

            <Label>Scorecards</Label>
            <Card>
              {a.scores.length === 0 && <T muted>No scorecards yet.</T>}
              {a.scores.map((x) => (
                <View key={x.stage} style={{ gap: 4 }}>
                  <T bold>{`${x.label}: ${x.count} scorecard${x.count === 1 ? "" : "s"}`}</T>
                  {x.mine && <T small>{`Yours: ${x.mine.overall} out of 5, ${a.recommend[x.mine.recommend] ?? x.mine.recommend}`}</T>}
                  {x.others ? x.others.map((o) => (
                    <View key={o.id}>
                      <T small>{`${o.who ?? "Someone"}: ${o.overall} out of 5, ${a.recommend[o.recommend] ?? o.recommend}`}</T>
                      {o.note ? <T small muted>{o.note}</T> : null}
                    </View>
                  )) : x.count > 0 ? <T small muted>{"Send yours for this stage to see everyone else's."}</T> : null}
                </View>
              ))}
            </Card>

            {done && <Card><T>{done}</T></Card>}
            {error && <ErrorText>{error}</ErrorText>}

            <Label>What next</Label>
            <Segments value={panel} onChange={(v) => { setPanel(v); setError(null); setDone(null); }}
              options={[{ value: "move", label: "Move" }, { value: "score", label: "Score" }, { value: "comment", label: "Comment" }, { value: "team", label: "Team" }]} />

            {panel === "move" && (
              <Card>
                {a.status === "disqualified" && <T small muted>{"They're disqualified. Moving them to a stage brings them back."}</T>}
                {stages.map((st) => (
                  <Row key={st.key} icon={to === st.key ? "check-circle" : "circle"} title={st.label}
                    right={st.key === a.stage ? <Chip>Now</Chip> : null} onPress={() => setTo(st.key === to ? null : st.key)} />
                ))}
                {to && (to !== a.stage || a.status === "disqualified") && (
                  <>
                    <T small>{b?.emails[to] ? `Moving them sends them the "${b.emails[to]}" email.` : b ? "No email goes to them." : "Checking what this stage sends…"}</T>
                    {b?.scorecards.includes(to) && <T small muted>The hiring team is asked for scorecards.</T>}
                    <Button icon="arrow-right" label={`Move to ${toLabel}`} busy={busy} disabled={!b}
                      onPress={async () => { if (await onJob({ action: "move", to }, `Moved to ${toLabel}.`)) setTo(null); }} />
                  </>
                )}
                {a.status === "active" && (
                  <>
                    <Divider />
                    {!disqualifying ? <Button kind="secondary" icon="x-circle" label="Disqualify" onPress={() => setDisqualifying(true)} /> : (
                      <>
                        <T bold>Why?</T>
                        {(b?.reasons ?? []).map((r) => (
                          <Row key={r} icon={outReason === r ? "check-circle" : "circle"} title={r} onPress={() => setOutReason(r)} />
                        ))}
                        <T small muted>{"No email goes to them from the phone. To email them as well, disqualify them on the Hub."}</T>
                        <Button kind="danger" label="Disqualify, no email" busy={busy} disabled={!outReason}
                          onPress={async () => { if (await onJob({ action: "disqualify", reason: outReason, email: "none" }, "Disqualified. No email was sent.")) { setDisqualifying(false); setOutReason(null); } }} />
                        <Button kind="secondary" label="Cancel" onPress={() => { setDisqualifying(false); setOutReason(null); }} />
                      </>
                    )}
                  </>
                )}
              </Card>
            )}

            {panel === "score" && (
              <Card>
                <T bold>{`Your scorecard for ${a.stageLabel}`}</T>
                {!scoring ? (
                  <>
                    {here?.mine ? <T small>{`You gave ${here.mine.overall} out of 5, ${a.recommend[here.mine.recommend] ?? here.mine.recommend}.`}</T> : <T small muted>{"You haven't scored them for this stage yet."}</T>}
                    <Button icon="star" label={here?.mine ? "Change my scorecard" : "Score them"} onPress={() => startScore(here?.mine ?? null)} />
                  </>
                ) : (
                  <>
                    {a.job.criteria.map((c) => (
                      <View key={c} style={{ gap: 4 }}>
                        <T small>{c}</T>
                        <Score value={ratings[c] ?? ""} onChange={(v) => setRatings({ ...ratings, [c]: v })} />
                      </View>
                    ))}
                    <T small bold>Overall</T>
                    <Score value={overall} onChange={setOverall} />
                    <T small bold>Would you hire them?</T>
                    <Segments value={recommend} onChange={setRecommend} options={Object.entries(a.recommend).map(([value, label]) => ({ value, label }))} />
                    <Field label="Notes (optional)" multiline value={scoreNote} onChangeText={setScoreNote} style={{ minHeight: 90, textAlignVertical: "top" }} />
                    <Button icon="check" label="Send my scorecard" busy={busy} onPress={sendScore} />
                    <Button kind="secondary" label="Cancel" onPress={() => setScoring(false)} />
                  </>
                )}
              </Card>
            )}

            {panel === "comment" && (
              <Card>
                <Field label="Comment" hint="The hiring team sees it on their record" multiline value={text} onChangeText={setText} style={{ minHeight: 90, textAlignVertical: "top" }} />
                <Button icon="message-square" label="Add the comment" busy={busy} disabled={!text.trim()}
                  onPress={async () => { if (await act({ action: "comment", text: text.trim() }, "Comment added.")) setText(""); }} />
              </Card>
            )}

            {panel === "team" && (
              <Card>
                <T small muted>{`Hiring team: ${a.job.team.map((x) => x.name).filter(Boolean).join(", ") || "no one yet"}`}</T>
                <Field label="Message" hint="They get it in the Hub, and by email if they have that on" multiline value={text} onChangeText={setText} style={{ minHeight: 90, textAlignVertical: "top" }} />
                <Button icon="send" label="Send to the hiring team" busy={busy} disabled={!text.trim()}
                  onPress={async () => { if (await act({ action: "team", text: text.trim() }, (r) => `Sent to ${r.told ?? "the team"} ${r.told === 1 ? "person" : "people"}.`)) setText(""); }} />
              </Card>
            )}

            {a.tasks.length > 0 && (
              <>
                <Label>Tasks</Label>
                <Card>
                  {a.tasks.map((t) => (
                    <Row key={t.id} icon={t.done ? "check-square" : "square"} title={t.title}
                      sub={[t.assignee, t.dueAt ? `due ${day(t.dueAt)}` : null].filter(Boolean).join(" · ") || null}
                      right={
                        <Pressable onPress={() => !busy && act({ action: "task_update", taskId: t.id, done: !t.done }, t.done ? "Task opened again." : "Task ticked off.")} hitSlop={8}
                          accessibilityRole="button" accessibilityLabel={t.done ? `Open ${t.title} again` : `Tick off ${t.title}`}>
                          <Chip tone={t.done ? "plain" : "ok"}>{t.done ? "Undo" : "Done"}</Chip>
                        </Pressable>
                      } />
                  ))}
                </Card>
              </>
            )}

            {a.comments.length > 0 && (
              <>
                <Label>Comments</Label>
                <Card>
                  {a.comments.map((c) => (
                    <View key={c.id} style={{ gap: 2 }}>
                      <T small muted>{`${c.who ?? "Someone"} · ${day(c.at)}`}</T>
                      <T>{c.text}</T>
                    </View>
                  ))}
                </Card>
              </>
            )}

            {a.log.length > 0 && (
              <>
                <Label>Recent</Label>
                <Card>
                  {a.log.slice(0, 6).map((x, i) => <T key={i} small muted>{`${day(x.at)}${x.who ? ` · ${x.who}` : ""}: ${x.text}`}</T>)}
                </Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
