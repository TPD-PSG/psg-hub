import { useState } from "react";
import { Alert, View } from "react-native";
import { Image } from "expo-image";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { pickPhoto, formWith, type Photo } from "@/lib/photo";
import { dayLabel, fromIso } from "@/lib/format";
import type { Ticket, Tickets } from "@/lib/meTypes";

const stateChip = (t: Ticket) => t.state === "expired" ? <Chip tone="danger">Ran out</Chip> : t.state === "soon" ? <Chip tone="warn">Soon</Chip> : t.expiresAt ? <Chip tone="ok">OK</Chip> : null;

export default function TicketsScreen() {
  const s = useSaved<Tickets>("me-tickets", "/api/crew-app/me/tickets");
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ kind: "", title: "", number: "", issuedAt: "", expiresAt: "" });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kinds = s.data?.kinds ?? [];

  const save = async () => {
    if (!photo) { setError("Add a photo of the card."); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<Tickets>("/api/crew-app/me/tickets", { form: formWith(f, photo) });
      s.set(r); setAdding(false); setPhoto(null); setF({ kind: "", title: "", number: "", issuedAt: "", expiresAt: "" });
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const remove = (t: Ticket) => Alert.alert(`Take off ${t.title}?`, "It comes off your record in the Hub.", [
    { text: "Keep it", style: "cancel" },
    { text: "Take it off", style: "destructive", onPress: async () => {
      try { s.set(await api<Tickets>(`/api/crew-app/me/tickets?id=${t.id}`, { method: "DELETE" })); } catch (e) { Alert.alert("Not taken off", errorText(e)); }
    } },
  ]);

  return (
    <>
      <BackHeader title="Tickets and skills" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          {!s.data ? <Empty>Loading…</Empty> : s.data.tickets.length === 0 ? <Empty>None added yet. Add your IPAF, PASMA, first aid and the rest, with a photo of each card.</Empty> : s.data.tickets.map((t, i) => (
            <View key={t.id}>
              {i > 0 && <Divider />}
              <Row title={t.title} right={stateChip(t)} onPress={t.canRemove ? () => remove(t) : undefined}
                sub={[t.kindLabel !== t.title ? t.kindLabel : null, t.number, t.expiresAt ? `runs out ${dayLabel(fromIso(t.expiresAt))} ${t.expiresAt.slice(0, 4)}` : null].filter(Boolean).join(" · ")} />
            </View>
          ))}
        </Card>
        {!adding && <Button label="Add a ticket" icon="plus" onPress={() => setAdding(true)} disabled={!s.online || !kinds.length} />}
        {adding && (
          <Card>
            <Label>What kind</Label>
            <View style={{ gap: 6 }}>
              {kinds.map((k) => <Segments key={k.value} value={f.kind} onChange={(v) => setF({ ...f, kind: v, title: f.title || k.label })} options={[{ value: k.value, label: k.label }]} />)}
            </View>
            <Field label="What it's called, as on the card" value={f.title} onChangeText={(v) => setF({ ...f, title: v })} />
            <Field label="Card number (if it has one)" value={f.number} onChangeText={(v) => setF({ ...f, number: v })} autoCapitalize="characters" />
            <DateField label="Issued" value={f.issuedAt} onChange={(v) => setF({ ...f, issuedAt: v })} />
            <DateField label="Runs out (if it does)" value={f.expiresAt} onChange={(v) => setF({ ...f, expiresAt: v })} />
            {photo && <Image source={{ uri: photo.uri }} style={{ width: "100%", height: 180 }} contentFit="contain" accessibilityLabel="The card" />}
            <Button kind="secondary" icon="camera" label={photo ? "Change the photo" : "Photo of the card"} onPress={async () => { const p = await pickPhoto(); if (p) setPhoto(p); }} />
            <ErrorText>{error}</ErrorText>
            <Button label="Save" onPress={save} busy={busy} disabled={!f.kind || !f.title} />
            <Button kind="secondary" label="Cancel" onPress={() => { setAdding(false); setError(null); }} />
          </Card>
        )}
        <T small muted>Tap one you added to take it off. The office can see them all when picking crew.</T>
      </Body>
    </>
  );
}
