import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, DateField, Empty, ErrorText, Field, H2, Label, T, TimeField, Toggle } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { dataUrl, hhmm, todayIso } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { theme } from "@/lib/theme";
import { showDo, showKey, type ShowView } from "@/lib/show";

// Report an accident or incident on the show (stage 4): the same report as the QR form, filed as you. It goes
// to the H&S leads and the show's team. With no signal it's kept (photos too) and sent later.
const KINDS = [
  ["accident", "Accident", "Someone was hurt"],
  ["near_miss", "Near miss", "No one hurt, but it could have been"],
  ["dangerous_occurrence", "Dangerous occurrence", "e.g. a collapse, a load dropped from height"],
  ["ill_health", "Ill health", "Someone taken ill at work"],
  ["property_damage", "Damage", "To kit or the building"],
] as const;
const TREATMENTS = [["none", "None needed"], ["first_aid", "First aid on site"], ["doctor", "Went to a GP / doctor"], ["hospital", "Went to hospital"], ["ambulance", "Ambulance called"]] as const;
const ROLES = ["Crew", "Cast", "Production team", "Venue staff", "Contractor", "Member of the public", "Other"];

function Pick<V extends string>({ value, options, onChange }: { value: V | null; options: readonly (readonly [V, string, string?])[]; onChange: (v: V) => void }) {
  return (
    <View style={{ gap: 2 }}>
      {options.map(([v, label, sub]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: value === v }}
          style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8 }}>
          <Feather name={value === v ? "check-circle" : "circle"} size={20} color={value === v ? theme.primary : theme.muted} />
          <View style={{ flex: 1 }}><T bold={value === v}>{label}</T>{sub ? <T small muted>{sub}</T> : null}</View>
        </Pressable>
      ))}
    </View>
  );
}

export default function Incident() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const x = s.data;
  const [kind, setKind] = useState<(typeof KINDS)[number][0] | null>(null);
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState(hhmm());
  const [venuePicked, setVenue] = useState<string | null>(null);
  const [f, setF] = useState({ location: "", description: "", immediateAction: "", witnesses: "", reporterContact: "", injuredName: "", injuredEmployer: "", injuryDetails: "", bodyPart: "", offWork: false });
  const [role, setRole] = useState<string | null>(null);
  const [treatment, setTreatment] = useState<(typeof TREATMENTS)[number][0] | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!x) return (<><BackHeader title="Report an incident" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);

  const venues = x.venues.map((v) => v.name);
  const venue = venuePicked ?? x.venues.find((v) => v.now)?.name ?? venues[0] ?? null;
  const hurt = kind === "accident" || kind === "ill_health";
  const set = (k: keyof typeof f) => (t: string) => setF({ ...f, [k]: t });

  const send = async () => {
    if (!kind) return setError("Pick what kind of incident it was");
    if (!f.description.trim()) return setError("Say what happened");
    const occurredAt = new Date(`${date}T${time || "00:00"}:00`);
    if (Number.isNaN(occurredAt.getTime())) return setError("Check the date and time");
    setBusy(true); setError(null);
    try {
      const json = {
        do: "incident", kind, occurredAt: occurredAt.toISOString(), venueName: venue, ...f, injuredRole: role, treatment,
        photos: await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }))),
      };
      const r = await showDo(x.id, json, `Incident report: ${x.name}`);
      setDone(r === "saved" ? "Saved on the phone: it sends as soon as you have signal." : "Sent to the H&S leads and the show's team.");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done) return (
    <>
      <BackHeader title="Report an incident" />
      <Body>
        <Card><H2>Thank you</H2><T>{done}</T><T muted>If someone needs help now, call 999 first, then tell the PM.</T></Card>
        <Button kind="secondary" label="Back to the show" onPress={() => router.back()} />
      </Body>
    </>
  );

  return (
    <>
      <BackHeader title="Report an incident" />
      <Body>
        <Card><T bold>{x.name}</T><T small muted>If someone needs help now, call 999 first. You can add more later with the PM.</T></Card>
        <Label>What kind</Label>
        <Card><Pick value={kind} options={KINDS} onChange={setKind} /></Card>
        <Label>When and where</Label>
        <Card>
          <DateField label="Date" value={date} onChange={setDate} />
          <TimeField label="Time" value={time} onChange={setTime} />
          {venues.length > 1 && <Pick value={venue} options={venues.map((v) => [v, v] as const)} onChange={setVenue} />}
          <Field label="Where exactly (optional)" placeholder="e.g. stage left wing, the get-in door" value={f.location} onChangeText={set("location")} />
        </Card>
        <Label>What happened</Label>
        <Card>
          <Field label="What happened" multiline value={f.description} onChangeText={set("description")} />
          <Field label="What was done straight away (optional)" multiline value={f.immediateAction} onChangeText={set("immediateAction")} />
          <Field label="Witnesses (optional)" value={f.witnesses} onChangeText={set("witnesses")} />
        </Card>
        {hurt && (<>
          <Label>Who was hurt or taken ill</Label>
          <Card>
            <Field label="Their name" value={f.injuredName} onChangeText={set("injuredName")} />
            <Pick value={role} options={ROLES.map((r) => [r, r] as const)} onChange={setRole} />
            <Field label="Who they work for (optional)" value={f.injuredEmployer} onChangeText={set("injuredEmployer")} />
            <Field label="The injury or illness" multiline value={f.injuryDetails} onChangeText={set("injuryDetails")} />
            <Field label="Part of the body (optional)" value={f.bodyPart} onChangeText={set("bodyPart")} />
            <T small bold>Treatment</T>
            <Pick value={treatment} options={TREATMENTS} onChange={setTreatment} />
            <Toggle label="They're off work because of it" value={f.offWork} onChange={(v) => setF({ ...f, offWork: v })} />
          </Card>
        </>)}
        <Label>Photos (optional)</Label>
        <Card>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {photos.map((p, i) => (
              <Pressable key={p.uri} onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
                <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} />
              </Pressable>
            ))}
          </View>
          {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
          {photos.length < 4 && <Button kind="secondary" icon="camera" label="Add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
        </Card>
        <Card><Field label="Your phone number (optional)" keyboardType="phone-pad" value={f.reporterContact} onChangeText={set("reporterContact")} /></Card>
        {error && <ErrorText>{error}</ErrorText>}
        <Button kind="danger" icon="send" label="Send the report" busy={busy} onPress={send} />
        <T small muted>Sent as you. The person hurt&apos;s details are only seen by the H&amp;S leads and the show&apos;s team.</T>
      </Body>
    </>
  );
}
