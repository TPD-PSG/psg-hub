import { useState } from "react";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Field, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { Hazards } from "@/components/Hazards";
import { useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { staffDo, type ApproveData } from "@/lib/staff";
import { HS_KEY, canCountersign, dmy, type MyHs, type RaView } from "@/lib/hs";

// Read and sign a risk assessment (stage 7i), from My H&S. The whole assessment on the phone (what, where,
// each hazard with its controls and risk before and after, who assessed and countersigned it), then
// "I've read and understood it". Uses the Hub's own route; saved for no signal, and a signature with no
// signal is sent later. Stage 7j: an H&S lead or director countersigns it here too, with their saved signature.
export default function RaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<RaView>(`hs-ra-${id}`, `/api/hs/ras/${id}`);
  const mine = useSaved<MyHs>(HS_KEY, null);
  const x = s.data;
  const [read, setRead] = useState(false);
  const [position, setPosition] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!x) return (<><BackHeader title="Risk assessment" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const ra = x.ra, signedAt = x.me.reader?.signedAt ?? null;

  const sign = async () => {
    setBusy(true); setError(null);
    try {
      const r = await staffDo(`/api/hs/ras/${ra.id}/readers`, "POST", { confirm: true, position: position.trim() || null }, `Signed ${ra.ref}`);
      const now = new Date().toISOString();
      s.set({ ...x, me: { ...x.me, reader: { position: position.trim() || x.me.reader?.position || null, signedAt: now } } });
      if (mine.data) mine.set({ ...mine.data, toSign: mine.data.toSign.map((t) => (t.key === `ra${ra.id}` ? { ...t, status: "signed" } : t)) });
      setNote(r === "saved" ? "Saved: it sends when you have signal." : null);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title={ra.ref} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{ra.title}</H2>
          <T muted>{ra.company.name}{ra.location ? ` · ${ra.location}` : ""}</T>
          {ra.description ? <T>{ra.description}</T> : null}
          {ra.status !== "current" && <Chip tone="warn">Not in force yet</Chip>}
          {ra.reviewDue ? <T small muted>{`Review due ${dmy(ra.reviewDue)}`}</T> : null}
        </Card>
        <Label>{`Hazards (${ra.hazards.length})`}</Label>
        <Card><Hazards hazards={ra.hazards} bands={x.bands} /></Card>
        <Label>Signed off</Label>
        <Card>
          <T>{`Assessed by ${ra.assessedName ?? "—"}${ra.assessedAt ? `, ${dmy(ra.assessedAt)}` : ""}`}</T>
          <T>{`Countersigned by ${ra.counterName ?? "—"}${ra.counterAt ? `, ${dmy(ra.counterAt)}` : ""}`}</T>
        </Card>
        {canCountersign(x).ok && <Countersign x={x} onDone={() => { s.refresh(); }} />}
        {(x.me.reader || ra.status === "current") && <Label>Read and sign</Label>}
        {(x.me.reader || ra.status === "current") && <Card>
          {signedAt ? <T bold>{`You signed it on ${dmy(signedAt)}. Thank you.`}</T>
            : ra.status !== "current" ? <T muted>You can sign it once it&apos;s in force.</T>
              : (<>
                  <Field label="Your position (optional)" placeholder="e.g. Production manager" value={position} onChangeText={setPosition} />
                  <Toggle label="I've read and understood it, and I'll follow it" value={read} onChange={setRead} />
                  <Button icon="check" label={`Sign as ${x.me.name || "me"}`} disabled={!read} busy={busy} onPress={sign} />
                </>)}
          {note && <T small muted>{note}</T>}
          {error && <ErrorText>{error}</ErrorText>}
        </Card>}
      </Body>
    </>
  );
}

/** Countersign with your saved signature (drawn or uploaded once on My Profile in the Hub). Needs signal:
 *  the Hub checks the assessment as it stands and says what's missing. */
function Countersign({ x, onDone }: { x: RaView; onDone: () => void }) {
  const { high } = canCountersign(x);
  const approve = useSaved<ApproveData>("staff-approve", null);
  const [position, setPosition] = useState("");
  const [sig, setSig] = useState<string | null | undefined>(undefined); // undefined: not fetched yet; null: none saved
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const load = async () => {
    setBusy(true); setError(null);
    try { setSig((await api<{ png: string | null }>("/api/me/signature")).png); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const go = async () => {
    if (!sig) return;
    setBusy(true); setError(null);
    try {
      await api(`/api/hs/ras/${x.ra.id}/sign`, { method: "POST", json: { as: "countersign", signature: sig, position: position.trim() } });
      if (approve.data) approve.set({ ...approve.data, hs: (approve.data.hs ?? []).filter((h) => h.key !== `ra${x.ra.id}`) });
      setDone(true); onDone();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <Label>Countersign</Label>
      <Card>
        {done ? <T bold>Countersigned. It&apos;s in force for a year, and everyone on its read list is asked to sign it.</T> : (<>
          <T>{`${x.ra.assessedName ?? "The assessor"} has signed it. Read it through above, then countersign it as ${x.me.name || "you"}.`}</T>
          {high && <Chip tone="danger">{"Still HIGH after controls: you're countersigning as a director"}</Chip>}
          <Field label="Your position" placeholder="e.g. Director" value={position} onChangeText={setPosition} />
          {sig === undefined ? <Button kind="secondary" icon="edit" label="Use my saved signature" busy={busy} onPress={load} />
            : sig === null ? <T muted>You haven&apos;t saved a signature yet. Save one on My Profile in the Hub, then come back to countersign.</T>
              : <Image source={{ uri: sig }} style={{ width: "100%", height: 90, backgroundColor: "#FFFFFF" }} contentFit="contain" accessibilityLabel="Your saved signature" />}
          {sig ? <Button icon="check" label="Countersign" disabled={!position.trim()} busy={busy} onPress={go} /> : null}
        </>)}
        {error && <ErrorText>{error}</ErrorText>}
      </Card>
    </>
  );
}
