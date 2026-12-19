import { useState } from "react";
import { Pressable, View } from "react-native";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, ErrorText, Field, H2, Label, T } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { dataUrl } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";

// Events stage 3.3 (mock-up "Phone run sheet": Report an issue): a live issue at the event, with photos, straight
// to the events team. With no signal it waits on the phone (photos too) and sends as soon as there's signal,
// keeping the time it was reported. Someone hurt is still an accident report and a 999 call.
export default function ReportIssue() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [text, setText] = useState("");
  const [place, setPlace] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const send = async () => {
    if (!text.trim()) return setError("Say what the issue is");
    setBusy(true); setError(null);
    const path = `/api/crew-app/events/${id}`;
    try {
      const json = { do: "issue", text, place, reportedAt: new Date().toISOString(), photos: await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }))) };
      try { await api(path, { json }); setDone("Sent to the events team."); }
      catch (e) { if (!isOffline(e)) throw e; await enqueue({ label: `Live issue: ${text.slice(0, 40)}`, method: "POST", path, json }); setDone("Saved on the phone: it sends as soon as you have signal."); }
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done) return (
    <>
      <BackHeader title="Report an issue" />
      <Body>
        <Card><H2>Thank you</H2><T>{done}</T><T muted>If it can&apos;t wait, radio or call the site manager too.</T></Card>
        <Button kind="secondary" label="Back to the run sheet" onPress={() => router.back()} />
      </Body>
    </>
  );
  return (
    <>
      <BackHeader title="Report an issue" />
      <Body>
        <Card>{name ? <T bold>{name}</T> : null}<T small muted>Someone hurt? Call 999 first, then tell the site manager.</T></Card>
        <Card>
          <Field label="What's the issue" value={text} onChangeText={setText} multiline placeholder="Queue at main gate past barrier 3" />
          <Field label="Where (optional)" value={place} onChangeText={setPlace} placeholder="Main gate" />
        </Card>
        <Label>Photos (optional)</Label>
        <Card>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {photos.map((p, i) => (
              <Pressable key={p.uri} accessibilityLabel="Take this photo off" onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
                <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} />
              </Pressable>
            ))}
          </View>
          {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
          {photos.length < 4 && <Button kind="secondary" icon="camera" label="Add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        <Button icon="send" label={busy ? "Sending…" : "Send"} busy={busy} disabled={busy} onPress={send} />
      </Body>
    </>
  );
}
