import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Field, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { SignatureBox } from "@/components/SignatureBox";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { day, todayIso } from "@/lib/crew";
import { showDo, showKey, type ShowView } from "@/lib/show";

// The CDM toolbox talk (stage 4): the same sign-off as the QR form on site, signed in the app after the
// safety briefing. On a tour it's signed at each venue. With no signal it's kept and sent later.
const BRIEFING = [
  "Perimeter of the construction zone", "Schedule and scope of works", "Site rules", "Fire and emergency procedures",
  "First aid and welfare arrangements", "Contact details of those in charge", "Information about significant risks",
];

export default function Toolbox() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const [f, setF] = useState({ employer: "", position: "", briefing: false, safety: false });
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"sent" | "saved" | null>(null);
  const x = s.data;
  if (!x) return (<><BackHeader title="Toolbox talk" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);

  const send = async () => {
    if (!f.briefing || !f.safety) return setError("Tick both to say you've had the briefing and will follow it");
    if (!signature) return setError("Sign in the box");
    setBusy(true); setError(null);
    try {
      const r = await showDo(x.id, { do: "toolbox", tourStopId: x.toolbox.stopId, employer: f.employer, position: f.position, signeeDate: todayIso(), signature, agreedBriefing: true, agreedSafety: true }, `Toolbox talk: ${x.name}`);
      s.set({ ...x, toolbox: { ...x.toolbox, signedAt: new Date().toISOString(), history: [{ venueName: x.toolbox.venueName, date: todayIso() }, ...x.toolbox.history] } });
      setDone(r);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done || x.toolbox.signedAt) return (
    <>
      <BackHeader title="Toolbox talk" />
      <Body>
        <Card>
          <H2>{done === "saved" ? "Saved: it sends when you have signal" : "Signed"}</H2>
          <T muted>CDM toolbox talk for {x.name}{x.toolbox.venueName ? ` at ${x.toolbox.venueName}` : ""}.</T>
          <Chip tone="ok">{done ? `Signed ${day(todayIso())}` : `Signed ${day(x.toolbox.signedAt!)}`}</Chip>
        </Card>
        {x.toolbox.history.length > 0 && (<><Label>You&apos;ve signed</Label><Card>{x.toolbox.history.map((h, i) => <T key={i}>{day(h.date)}{h.venueName ? ` · ${h.venueName}` : ""}</T>)}</Card></>)}
        <Button kind="secondary" label="Back to the show" onPress={() => router.back()} />
      </Body>
    </>
  );

  return (
    <>
      <BackHeader title="Toolbox talk" />
      <Body>
        <SavedLine online={s.online} savedAt={s.savedAt} />
        <Card>
          <H2>CDM toolbox talk</H2>
          <T muted>{x.name}{x.toolbox.venueName ? ` · ${x.toolbox.venueName}` : ""} · {day(todayIso())}</T>
          <T small muted>Sign once you&apos;ve had the safety briefing on site.</T>
        </Card>
        <Card>
          <Toggle label="I have attended and fully understood the CDM safety briefing before starting work" sub={`Including: ${BRIEFING.join(", ").toLowerCase()}.`} value={f.briefing} onChange={(v) => setF({ ...f, briefing: v })} />
          <Toggle label="I'll follow all of the safety briefing from production and the venue, and if I'm unsure about anything I'll check with a senior member of the team" value={f.safety} onChange={(v) => setF({ ...f, safety: v })} />
        </Card>
        <Card>
          <Field label="Employer (optional)" placeholder="Your company, if you have one" value={f.employer} onChangeText={(t) => setF({ ...f, employer: t })} />
          <Field label="Position (optional)" placeholder="e.g. Stage crew" value={f.position} onChangeText={(t) => setF({ ...f, position: t })} />
          <View style={{ gap: 6 }}><T small bold>Your signature</T><SignatureBox onChange={setSignature} /></View>
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        <Button icon="check" label="Sign" busy={busy} onPress={send} />
        <T small muted>The PM sees it with the QR code sign-offs on the show&apos;s H&amp;S tab. With no signal it&apos;s kept and sent later.</T>
      </Body>
    </>
  );
}
