import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, TimeField, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { isoDay } from "@/lib/format";
import { theme } from "@/lib/theme";
import { WHERE } from "@/lib/office";
import { LENGTHS, MAX_INVITEES, MAX_SLOTS, lengthText, slotLine, ukMoment, type PollList } from "@/lib/polls";

// Make a meeting poll (stage 7b), as on the website: a name, the show if it's for one, how long, where,
// the times to choose from and who's invited (Hub people, or anyone else by name and email). Hub people
// hear about it in the Hub; the organiser shares the link with anyone else. Needs signal.
type Guest = { userId?: number; name: string; email?: string; mustAttend: boolean };
type Where = "teams" | "zoom" | "in_person" | "phone";

export default function NewPoll() {
  const s = useSaved<PollList>("staff-polls", "/api/meeting-polls");
  const d = s.data;
  const [title, setTitle] = useState("");
  const [showId, setShowId] = useState<number | null>(null);
  const [showQ, setShowQ] = useState("");
  const [length, setLength] = useState(60);
  const [where, setWhere] = useState<Where>("teams");
  const [whereText, setWhereText] = useState("");
  const [note, setNote] = useState("");
  const [day, setDay] = useState(() => isoDay(new Date(Date.now() + 86_400_000)));
  const [time, setTime] = useState("10:00");
  const [times, setTimes] = useState<string[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [q, setQ] = useState("");
  const [outName, setOutName] = useState("");
  const [outEmail, setOutEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shows = useMemo(() => (d?.productions ?? []).filter((p) => showQ.trim().length > 1 && p.name.toLowerCase().includes(showQ.trim().toLowerCase())).slice(0, 8), [d, showQ]);
  const people = useMemo(() => (d?.people ?? []).filter((p) => p.id !== d?.me && !guests.some((g) => g.userId === p.id) && q.trim().length > 1 && p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [d, q, guests]);
  const show = d?.productions?.find((p) => p.id === showId) ?? null;

  const addTime = () => {
    setError(null);
    const at = ukMoment(day, time);
    if (!at) return setError("Choose a day and a time.");
    if (new Date(at).getTime() < Date.now()) return setError("That time has gone.");
    if (times.includes(at)) return setError("That time is on the list already.");
    if (times.length >= MAX_SLOTS) return setError(`${MAX_SLOTS} times at most.`);
    setTimes((t) => [...t, at].sort());
  };
  const addOutside = () => {
    const name = outName.replace(/\s+/g, " ").trim();
    if (!name) return setError("Give their name.");
    const email = outEmail.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("That email address doesn't look right.");
    setError(null);
    setGuests((g) => [...g, { name, email: email || undefined, mustAttend: false }]);
    setOutName(""); setOutEmail("");
  };

  const make = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ id: number }>("/api/meeting-polls", {
        method: "POST",
        json: { title: title.trim(), productionId: showId, lengthMins: length, whereKind: where, whereText: whereText.trim() || null, note: note.trim() || null, slots: times, invitees: guests },
      });
      router.replace(`/polls/${r.id}`);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (d && !d.canCreate) return (<><BackHeader title="Make a poll" /><Body><Card><Empty>Only PSG staff can make meeting polls.</Empty></Card></Body></>);
  const chip = (on: boolean, label: string, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: "center", borderWidth: 1, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primary : theme.panel }}>
      <Text style={{ color: on ? theme.onPrimary : theme.text, fontWeight: on ? "700" : "500" }}>{label}</Text>
    </Pressable>
  );

  return (
    <>
      <BackHeader title="Make a poll" />
      <Body>
        {!s.online && <Card><T muted>No signal. Making a poll needs signal.</T></Card>}
        <Card>
          <Field label="What's the meeting?" value={title} onChangeText={setTitle} placeholder="e.g. Production meeting" maxLength={120} />
          <Label>For a show (optional)</Label>
          {show ? <Row title={show.name} sub="Tap to change" icon="film" onPress={() => { setShowId(null); setShowQ(""); }} /> : (
            <>
              <Field label="Find a show" value={showQ} onChangeText={setShowQ} placeholder="Type part of its name" />
              {shows.map((p) => <Row key={p.id} title={p.name} icon="plus" onPress={() => { setShowId(p.id); setShowQ(""); }} />)}
            </>
          )}
        </Card>

        <Label>How long</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{LENGTHS.map((m) => chip(length === m, lengthText(m), () => setLength(m)))}</View>
        <Label>Where</Label>
        <Segments<Where> value={where} onChange={setWhere} options={(["teams", "zoom", "in_person", "phone"] as Where[]).map((w) => ({ value: w, label: WHERE[w] }))} />
        {(where === "in_person" || where === "phone") && <Card><Field label={where === "phone" ? "Number to ring (optional)" : "Address (optional)"} value={whereText} onChangeText={setWhereText} /></Card>}

        <Label>Times to choose from</Label>
        <Card>
          <DateField label="Day" value={day} onChange={setDay} minimum={new Date()} />
          <TimeField label="Starts" value={time} onChange={setTime} />
          <Button label="Add this time" icon="plus" kind="secondary" onPress={addTime} />
          {times.length === 0 ? <Empty>Add at least one time.</Empty> : times.map((t, i) => (
            <View key={t}>
              {i > 0 && <Divider />}
              <Row title={slotLine(t, length)} icon="clock" right={<Feather name="x" size={20} color={theme.muted} />} onPress={() => setTimes((x) => x.filter((y) => y !== t))} />
            </View>
          ))}
        </Card>

        <Label>Who&apos;s invited</Label>
        <Card>
          <Field label="Find someone in the Hub" value={q} onChangeText={setQ} placeholder="Type part of their name" />
          {people.map((p) => <Row key={p.id} title={p.name} sub={p.role === "freelancer" ? "Freelancer" : null} icon="user-plus" onPress={() => { if (guests.length < MAX_INVITEES) setGuests((g) => [...g, { userId: p.id, name: p.name, mustAttend: false }]); setQ(""); }} />)}
          <Divider />
          <T small muted>Someone outside the Hub</T>
          <Field label="Name" value={outName} onChangeText={setOutName} />
          <Field label="Email (optional, for the invite)" value={outEmail} onChangeText={setOutEmail} autoCapitalize="none" keyboardType="email-address" />
          <Button label="Add them" icon="plus" kind="secondary" onPress={addOutside} />
          {guests.length === 0 ? <Empty>Nobody yet. You can still make it and share the link.</Empty> : guests.map((g, i) => (
            <View key={`${g.userId ?? g.name}-${i}`} style={{ gap: 4 }}>
              <Divider />
              <Row title={g.name} sub={g.userId ? "In the Hub" : g.email ?? "No email"} right={<Feather name="x" size={20} color={theme.muted} />} onPress={() => setGuests((x) => x.filter((_, j) => j !== i))} />
              <Toggle label="Must come" value={g.mustAttend} onChange={(v) => setGuests((x) => x.map((y, j) => (j === i ? { ...y, mustAttend: v } : y)))} />
            </View>
          ))}
        </Card>

        <Card><Field label="Note for everyone (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} /></Card>
        <ErrorText>{error}</ErrorText>
        <Button label="Make the poll" icon="check" onPress={make} busy={busy} disabled={!s.online || !title.trim() || !times.length} />
        <T small muted>People in the Hub are told in the Hub. Anyone else gets the link from you (Share the voting link on the poll).</T>
      </Body>
    </>
  );
}
