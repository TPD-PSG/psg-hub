import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Empty, ErrorText, Field, H2, Label, SavedLine, T } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { callNumber, openMaps, type OfferView } from "@/lib/crew";

// A hire or show crew job (the older offers): see it and say whether you're free. Works with no signal.
export default function OfferScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const s = useSaved<OfferView>(`crew-offer-${token}`, `/api/crew-offer/${token}`);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const d = s.data;
  const answer = async (a: "available" | "unavailable") => {
    if (!d) return;
    const json = { answer: a, note };
    setBusy(true); setError(null); setMsg(null);
    try { s.set(await api<OfferView>(`/api/crew-offer/${token}`, { json })); }
    catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `${a === "available" ? "Free" : "Can't do"}: ${d.job.role}`, method: "POST", path: `/api/crew-offer/${token}`, json });
        setMsg("No signal: saved on this phone. It goes when you're back online.");
        s.set({ ...d, canAnswer: false });
      } else setError(errorText(e));
    }
    setBusy(false);
  };
  if (!d) return (<><BackHeader title="Crew job" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>Loading…</Empty></Card></Body></>);
  const j = d.job;
  return (
    <>
      <BackHeader title={j.role} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{j.role}{j.for ? ` · ${j.for}` : ""}</H2>
          <T bold>{j.date}</T>
          {j.days?.map((x) => <T key={x} small muted>• {x}</T>)}
          {j.time && <T>{j.time}</T>}
          {j.pay && <T>Pay: {j.pay}</T>}
          <T muted>{d.message}</T>
        </Card>
        {msg && <Card><T>{msg}</T></Card>}
        {j.location && (<><Label>Where</Label><Card><T>{j.location}</T><Button kind="secondary" icon="navigation" label="Directions" onPress={() => openMaps(j.location!)} /></Card></>)}
        {j.notes && (<><Label>Notes</Label><Card><T>{j.notes}</T></Card></>)}
        {d.canAnswer && (
          <Card>
            <Field label="Anything to tell us? (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
            <ErrorText>{error}</ErrorText>
            <Button label="I'm free" icon="check" onPress={() => answer("available")} busy={busy} />
            <Button kind="secondary" label="I can't do it" onPress={() => answer("unavailable")} busy={busy} />
          </Card>
        )}
        {j.phone && <Button kind="secondary" icon="phone" label={`Call ${j.company}`} onPress={() => callNumber(j.phone!)} />}
      </Body>
    </>
  );
}
