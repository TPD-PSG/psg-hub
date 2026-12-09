import { useState } from "react";
import { BackHeader, Body, Button, Card, Empty, ErrorText, Field, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import type { AskView } from "@/lib/crew";
import { useLocalSearchParams } from "expo-router";

// One "Are you free?" question: tick the days you can do and send. Works with no signal (sent later).
export default function FreeAnswer() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const s = useSaved<AskView>(`crew-ask-${token}`, `/api/crew-availability/${token}`);
  const [picked, setFree] = useState<string[] | null>(null);
  const [typed, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const d = s.data;
  // Start from their last answer, until they change it
  const free = picked ?? d?.job.days.filter((x) => x.free).map((x) => x.id) ?? null;
  const note = typed ?? d?.note ?? "";

  const send = async () => {
    if (!d || !free) return;
    const json = { freeDayIds: free, note };
    setBusy(true); setError(null); setMsg(null);
    try {
      s.set(await api<AskView>(`/api/crew-availability/${token}`, { json }));
      setMsg("Sent. The PM has been told.");
    } catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Are you free: ${d.job.role}, ${d.job.name}`, method: "POST", path: `/api/crew-availability/${token}`, json });
        setMsg("No signal: saved on this phone. It goes when you're back online.");
      } else setError(errorText(e));
    }
    setBusy(false);
  };

  if (!d) return (<><BackHeader title="Are you free?" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>Loading…</Empty></Card></Body></>);
  const all = d.job.days.map((x) => x.id);
  return (
    <>
      <BackHeader title="Are you free?" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{d.job.role}</H2>
          <T>{d.job.name}{d.job.where ? ` · ${d.job.where}` : ""}</T>
          <T small muted>From {d.job.company}. Saying you&apos;re free doesn&apos;t book you.</T>
          {d.answered && <T small muted>Your answer: {d.answered}</T>}
        </Card>
        {msg && <Card><T>{msg}</T></Card>}
        {d.message && <Card><T muted>{d.message}</T></Card>}
        {d.canAnswer && free && (
          <>
            <Label>Tick the days you can do</Label>
            <Card>
              {d.job.days.map((x) => <Toggle key={x.id} label={x.line} value={free.includes(x.id)} onChange={(v) => setFree(v ? [...free, x.id] : free.filter((y) => y !== x.id))} />)}
              <Button kind="secondary" label={free.length === all.length ? "Clear all" : "I can do them all"} onPress={() => setFree(free.length === all.length ? [] : all)} />
            </Card>
            <Field label="Anything to tell the PM? (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
            <ErrorText>{error}</ErrorText>
            <Button label={free.length ? `Send: free on ${free.length} of ${all.length}` : "Send: I can't do any"} onPress={send} busy={busy} />
          </>
        )}
      </Body>
    </>
  );
}
