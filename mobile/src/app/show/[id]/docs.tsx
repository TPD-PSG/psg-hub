import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { day } from "@/lib/crew";
import { openShowFile, showDo, showKey, type SignDoc, type ShowView } from "@/lib/show";

// Documents to read and sign (stage 4): RAMS and method statements the PM ticked for crew. Open it, read it,
// then sign; each version is signed once, and a new version asks again. Opened files stay on the phone.
export default function Docs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const x = s.data;
  if (!x) return (<><BackHeader title="Read and sign" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);

  const k = (d: SignDoc) => `${d.id}:${d.version}`;
  const open = async (d: SignDoc) => {
    setBusy(d.id); setError(null);
    try { await openShowFile(x.id, "hs", d.id, d.name, d.mime, d.version); setOpened((o) => new Set(o).add(k(d))); }
    catch (e) { setError(e instanceof Error ? e.message : "That didn't open."); }
    setBusy(null);
  };
  const sign = async (d: SignDoc) => {
    setBusy(d.id); setError(null);
    try {
      const r = await showDo(x.id, { do: "sign", docId: d.id, version: d.version }, `Signed ${d.name}`);
      s.set({ ...x, documents: x.documents.map((y) => (y.id === d.id ? { ...y, signedAt: new Date().toISOString() } : y)) });
      setSaved(r === "saved" ? "Saved: it sends when you have signal." : null);
    } catch (e) { setError(errorText(e)); s.refresh(); }
    setBusy(null);
  };
  const toSign = x.documents.filter((d) => !d.signedAt), signed = x.documents.filter((d) => d.signedAt);

  return (
    <>
      <BackHeader title="Read and sign" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {x.documents.length === 0 && <Card><Empty>No documents to sign on this show yet.</Empty></Card>}
        {error && <ErrorText>{error}</ErrorText>}
        {saved && <T small muted>{saved}</T>}
        {toSign.length > 0 && <Label>{`To read and sign (${toSign.length})`}</Label>}
        {toSign.map((d) => (
          <Card key={d.id}>
            <T bold>{d.name}</T>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Chip tone="warn">{d.signedOlder ? "New version: sign again" : "To sign"}</Chip>
              <Chip>{`Version ${d.version}`}</Chip>
            </View>
            <Button kind="secondary" icon="file-text" label={busy === d.id && !opened.has(k(d)) ? "Opening…" : "Open and read"} onPress={() => open(d)} />
            <Button icon="check" label="I've read it: sign" disabled={!opened.has(k(d))} busy={busy === d.id && opened.has(k(d))} onPress={() => sign(d)} />
            {!opened.has(k(d)) && <T small muted>Open it first, then sign.</T>}
          </Card>
        ))}
        {signed.length > 0 && (<>
          <Label>Signed</Label>
          <Card>{signed.map((d) => (
            <View key={d.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <Pressable style={{ flexShrink: 1 }} onPress={() => open(d)}><T>{d.name}</T></Pressable>
              <Chip tone="ok">{`v${d.version} · ${day(d.signedAt!)}`}</Chip>
            </View>
          ))}</Card>
        </>)}
      </Body>
    </>
  );
}
