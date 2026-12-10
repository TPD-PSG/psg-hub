import { useState } from "react";
import { Linking, Share, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, Segments, T, Toggle } from "@/components/ui";
import { api, apiBase, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { staffDo } from "@/lib/staff";
import { dayLabel, timeLabel } from "@/lib/format";
import { WHERE } from "@/lib/office";
import { ANSWER_LABEL, STATUS_WORD, lengthText, slotLine, type Answer, type PollView } from "@/lib/polls";

// One meeting poll (stage 7b). Everyone invited votes here (kept and sent later with no signal).
// The organiser (or an admin) sees who said what, picks the time (the website's own step: the invite
// and calendar file are emailed and the Teams or Zoom link made), reminds, reopens or cancels.
// Those need signal, and each asks first.
type Ask = { kind: "confirm"; slotId: number } | { kind: "cancel" } | { kind: "reopen" } | { kind: "delete" } | null;

export default function Poll() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<PollView>(`poll-${id}`, `/api/meeting-polls/${id}`);
  const d = s.data;
  const [picked, setPicked] = useState<Record<string, Answer> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [makeLink, setMakeLink] = useState(true);
  const [link, setLink] = useState("");
  const [where, setWhere] = useState("");

  if (!d) {
    return (<><BackHeader title="Meeting poll" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.error ?? "Loading…"}</Empty></Card></Body></>);
  }
  const p = d.poll;
  const mine: Record<string, Answer> = picked ?? d.me.myAnswers ?? {};
  const setMine = (f: (m: Record<string, Answer>) => Record<string, Answer>) => setPicked(f(mine));
  const online = s.online;
  const answers: Answer[] = p.ifNeedBe ? ["yes", "maybe", "no"] : ["yes", "no"];
  const chosen = d.slots.find((x) => x.id === p.confirmedSlotId);
  const linkKind = p.whereKind === "teams" || p.whereKind === "zoom" ? p.whereKind : null;
  const canAuto = !!(linkKind && d.autoLinks?.[linkKind as "teams" | "zoom"]);
  const seeNames = d.me.canRun || p.showVotes;
  const changed = d.slots.some((x) => (mine[x.id] ?? null) !== (d.me.myAnswers[x.id] ?? null));

  const run = async (key: string, fn: () => Promise<PollView | null>, done?: string) => {
    setBusy(key); setError(null); setNote(null);
    try {
      const fresh = await fn();
      if (fresh) s.set(fresh);
      if (done) setNote(done);
      setAsk(null);
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const vote = () => run("vote", async () => {
    const r = await staffDo(`/api/meeting-polls/${p.id}/vote`, "POST", { answers: mine }, `Vote: ${p.title}`);
    setPicked(null);
    if (r === "saved") { s.set({ ...d, me: { ...d.me, myAnswers: mine } }); setNote("No signal: your answers are saved and will send when you're back online."); return null; }
    return await api<PollView>(`/api/meeting-polls/${p.id}`);
  }, "Your answers are in.");

  const sentWords = (r: PollView) => {
    if (r.linkError) return r.linkError;
    if (!r.sent) return "Done.";
    if (!r.sent.mailOn) return "Done. Emails aren't set up on this Hub, so nobody was emailed.";
    return `Done. Emailed ${r.sent.emailed} of ${r.sent.to}${r.sent.failed ? `; ${r.sent.failed} couldn't be sent` : ""}.`;
  };
  const patch = (key: string, body: Record<string, unknown>) => run(key, async () => {
    const r = await api<PollView>(`/api/meeting-polls/${p.id}`, { method: "PATCH", json: body });
    setTimeout(() => setNote(sentWords(r)), 0);
    return r;
  });
  const remind = () => run("remind", async () => {
    const r = await api<PollView & { reminded: { hub: number; emailed: number; noEmail: string[] } }>(`/api/meeting-polls/${p.id}/remind`, { method: "POST" });
    setTimeout(() => setNote(`Reminder sent: ${r.reminded.hub} in the Hub${r.reminded.emailed ? `, ${r.reminded.emailed} by email` : ""}.${r.reminded.noEmail.length ? ` No email for ${r.reminded.noEmail.join(", ")}.` : ""}`), 0);
    return r;
  });
  const remove = () => run("delete", async () => {
    await api(`/api/meeting-polls/${p.id}`, { method: "DELETE" });
    router.back();
    return null;
  });

  const names = (slotId: number, a: Answer) => d.people.filter((x) => x.answers[slotId] === a).map((x) => x.name);
  const waiting = d.people.filter((x) => !x.voted).map((x) => x.name);

  return (
    <>
      <BackHeader title="Meeting poll" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}><H2>{p.title}</H2></View>
            <Chip tone={p.status === "confirmed" ? "ok" : p.status === "cancelled" ? "danger" : "plain"}>{STATUS_WORD[p.status] ?? p.status}</Chip>
          </View>
          <T muted small>{[p.production?.name, `Organised by ${p.owner.name}`, lengthText(p.lengthMins), WHERE[p.whereKind] ?? p.whereKind].filter(Boolean).join(" · ")}</T>
          {p.whereText && <T small>{p.whereText}</T>}
          {p.note && <T small>{p.note}</T>}
          {p.closesAt && p.status === "open" && <T small muted>Voting closes {dayLabel(p.closesAt)} at {timeLabel(p.closesAt)}</T>}
          <T small muted>{d.votedCount} of {d.invitedCount} invited have voted{waiting.length && seeNames ? `. Waiting for ${waiting.join(", ")}` : ""}</T>
          {chosen && <T bold>{slotLine(chosen.startAt, p.lengthMins)}</T>}
          {chosen && p.videoLink && <Button label={`Join on ${WHERE[p.whereKind] ?? "the call"}`} icon="video" onPress={() => Linking.openURL(p.videoLink!)} />}
        </Card>
        <ErrorText>{error}</ErrorText>
        {note && <Card><T>{note}</T></Card>}

        {d.me.canVote && d.voting.open && (
          <>
            <Label>Your answers</Label>
            <Card>
              {d.slots.map((x, i) => (
                <View key={x.id} style={{ gap: 8 }}>
                  {i > 0 && <Divider />}
                  <T bold>{slotLine(x.startAt, p.lengthMins)}</T>
                  <Segments<Answer | "">
                    value={mine[x.id] ?? ""}
                    options={answers.map((a) => ({ value: a, label: ANSWER_LABEL[a] }))}
                    onChange={(v) => setMine((m) => ({ ...m, [x.id]: v as Answer }))} />
                </View>
              ))}
              <Button label="Send my answers" icon="check" onPress={vote} busy={busy === "vote"} disabled={!Object.keys(mine).length || !changed} />
            </Card>
          </>
        )}
        {!d.voting.open && d.voting.why && <Card><T muted>{d.voting.why}</T></Card>}

        <Label>The times</Label>
        <Card>
          {d.slots.length === 0 ? <Empty>No times on this poll.</Empty> : d.slots.map((x, i) => {
            const sc = d.scores.find((y) => y.slotId === x.id);
            return (
              <View key={x.id} style={{ gap: 6 }}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: "row", gap: 8, justifyContent: "space-between" }}>
                  <T bold style={{ flex: 1 }}>{slotLine(x.startAt, p.lengthMins)}</T>
                  {x.id === p.confirmedSlotId ? <Chip tone="ok">Chosen</Chip> : x.id === d.bestSlotId && p.status === "open" ? <Chip tone="ok">Best</Chip> : null}
                </View>
                {sc && <T small muted>{`${sc.yes} yes${p.ifNeedBe ? `, ${sc.maybe} if need be` : ""}, ${sc.no} no`}</T>}
                {sc && sc.mustMissing > 0 && <T small danger>{`${sc.mustMissing} who must come ${sc.mustMissing === 1 ? "hasn't" : "haven't"} said they can`}</T>}
                {seeNames && answers.map((a) => { const n = names(x.id, a); return n.length ? <T key={a} small>{ANSWER_LABEL[a]}: {n.join(", ")}</T> : null; })}
                {d.me.canRun && p.status !== "cancelled" && x.id !== p.confirmedSlotId && (
                  ask?.kind === "confirm" && ask.slotId === x.id ? (
                    <View style={{ gap: 8 }}>
                      <T bold>Pick this time?</T>
                      <T small>{d.invite?.to.length ? `The invite and calendar file go to ${d.invite.to.join(", ")}.` : "Nobody has an email address, so no invites go out."}{d.invite?.noEmail.length ? ` No email for ${d.invite.noEmail.join(", ")}.` : ""}{p.status === "confirmed" ? " They're told the time has moved." : ""}</T>
                      {d.invite && !d.invite.mailOn && <T small muted>Emails aren&apos;t set up on this Hub.</T>}
                      {canAuto && !p.onlineProvider && <Toggle label={`Make the ${WHERE[p.whereKind]} link`} sub="The Hub makes the meeting and puts its link in the invite" value={makeLink} onChange={setMakeLink} />}
                      {linkKind && !(canAuto && makeLink) && !p.onlineProvider && <Field label="Meeting link (optional)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" />}
                      {!linkKind && <Field label={p.whereKind === "phone" ? "Number to ring (optional)" : "Address (optional)"} value={where || p.whereText || ""} onChangeText={setWhere} />}
                      <Button label="Yes, pick it and send the invites" icon="send" disabled={!online}
                        busy={busy === "confirm"}
                        onPress={() => patch("confirm", { action: "confirm", slotId: x.id, ...(canAuto && makeLink && !p.onlineProvider ? { makeLink: true } : {}), ...(link.trim() ? { videoLink: link.trim() } : {}), ...(!linkKind && where.trim() ? { whereText: where.trim() } : {}) })} />
                      <Button label="Not now" kind="secondary" onPress={() => setAsk(null)} />
                    </View>
                  ) : (
                    <Button label={p.status === "confirmed" ? "Move it to this time" : "Pick this time"} icon="calendar" kind={x.id === d.bestSlotId ? "primary" : "secondary"} disabled={!online} onPress={() => { setAsk({ kind: "confirm", slotId: x.id }); setLink(""); setWhere(""); }} />
                  )
                )}
              </View>
            );
          })}
        </Card>

        {d.me.canRun && (
          <>
            <Label>Organiser</Label>
            <Card>
              {!online && <T small muted>These need signal.</T>}
              {p.status === "open" && <Button label="Share the voting link" icon="share-2" kind="secondary" onPress={() => Share.share({ message: `When can you make ${p.title}? Say which times work: ${apiBase()}/p/${p.code}` }).catch(() => null)} />}
              {p.status === "open" && waiting.length > 0 && <Button label="Remind people who haven't voted" icon="bell" kind="secondary" onPress={remind} busy={busy === "remind"} disabled={!online} />}
              {p.status === "confirmed" && <Button label="Reopen voting" icon="rotate-ccw" kind="secondary" disabled={!online} onPress={() => setAsk({ kind: "reopen" })} />}
              {p.status !== "cancelled" && <Button label="Cancel the meeting" icon="x-circle" kind="secondary" disabled={!online} onPress={() => setAsk({ kind: "cancel" })} />}
              {p.status === "cancelled" && <Button label="Reopen voting" icon="rotate-ccw" kind="secondary" disabled={!online} onPress={() => setAsk({ kind: "reopen" })} />}
              <Button label="Delete the poll" icon="trash-2" kind="secondary" disabled={!online} onPress={() => setAsk({ kind: "delete" })} />
              {(ask?.kind === "cancel" || ask?.kind === "reopen" || ask?.kind === "delete") && (
                <View style={{ gap: 8 }}>
                  <T bold>{ask.kind === "cancel" ? "Cancel this meeting?" : ask.kind === "reopen" ? "Reopen voting?" : "Delete this poll and its votes?"}</T>
                  <T small>{p.status === "confirmed" ? "Everyone invited is told the meeting is off, and the Teams or Zoom meeting the Hub made is deleted." : ask.kind === "delete" ? "This can't be undone." : "Nobody is emailed, as no time was set."}</T>
                  <Button label={ask.kind === "cancel" ? "Yes, cancel it" : ask.kind === "reopen" ? "Yes, reopen" : "Yes, delete it"} busy={busy === ask.kind}
                    onPress={() => (ask.kind === "delete" ? remove() : patch(ask.kind, { action: ask.kind }))} />
                  <Button label="Not now" kind="secondary" onPress={() => setAsk(null)} />
                </View>
              )}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
