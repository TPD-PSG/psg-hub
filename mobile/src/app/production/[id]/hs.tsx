import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { whenLabel } from "@/lib/format";
import { showKey, type ShowHs } from "@/lib/pmShows";

// H&S on a show (stage 6): the documents crew read and sign in the app, who has signed this version and who
// hasn't, and a button to remind the ones who haven't (a notification in their app). Then the toolbox talk.
type Reminded = { sent: number; held: number; noApp: string[] };
const said = (r: Reminded) => [
  r.sent ? `Reminded ${r.sent} ${r.sent === 1 ? "person" : "people"}.` : r.held || r.noApp.length ? "" : "Nobody new to remind.",
  r.held ? `${r.held} were reminded in the last 12 hours, so left alone.` : "",
  r.noApp.length ? `Not on the app, so not reminded: ${r.noApp.join(", ")}.` : "",
].filter(Boolean).join(" ");

export default function Hs() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowHs>(showKey(id, "hs"), `/api/staff-app/shows/${id}/hs`);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const d = s.data;
  const signDocs = d?.docs.filter((x) => x.crewSign) ?? [];
  const waiting = signDocs.reduce((n, x) => n + x.waiting.length, 0);

  const remind = async (docId: number | null) => {
    const key = docId ? String(docId) : "all";
    setBusy(key); setError(null); setDone(null);
    try {
      setDone(said(await api<Reminded>(`/api/staff-app/shows/${id}/hs`, { json: { docId } })));
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="H&S" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            <Label>Read and sign in the crew app</Label>
            {signDocs.length === 0 ? <Card><T muted>No documents for crew to sign. Tick one on the show&apos;s H&amp;S tab on the website.</T></Card> : (
              <>
                {waiting > 0 && (
                  <Card>
                    <T>{waiting} signature{waiting === 1 ? "" : "s"} still to come.</T>
                    <Button icon="bell" label="Remind everyone who hasn't signed" onPress={() => remind(null)} busy={busy === "all"} disabled={!!busy} />
                  </Card>
                )}
                <ErrorText>{error}</ErrorText>
                {done && <Card><T>{done}</T></Card>}
                {signDocs.map((x) => (
                  <Card key={x.id}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <T bold style={{ flex: 1 }}>{x.name}</T>
                      <Chip tone={x.waiting.length ? "warn" : "ok"}>{x.waiting.length ? `${x.waiting.length} not signed` : "All signed"}</Chip>
                    </View>
                    {x.version > 1 && <T small muted>Version {x.version}: everyone signs again</T>}
                    {x.waiting.length > 0 && <T small>Not signed: {x.waiting.join(", ")}</T>}
                    {x.signed.length > 0 && <T small muted>Signed: {x.signed.map((p) => p.name).join(", ")}</T>}
                    {x.waiting.length > 0 && <Button kind="secondary" icon="bell" label={x.waiting.length === 1 ? "Remind the one who hasn't" : `Remind the ${x.waiting.length} who haven't`} onPress={() => remind(x.id)} busy={busy === String(x.id)} disabled={!!busy} />}
                  </Card>
                ))}
              </>
            )}
            <Label>{`Toolbox talk (${d.toolbox.count} signed)`}</Label>
            <Card>
              {d.toolbox.recent.length === 0 ? <T muted>Nobody has signed the toolbox talk yet.</T> : d.toolbox.recent.map((t, i) => (
                <View key={t.id} style={{ gap: 1 }}>
                  {i > 0 && <Divider />}
                  <T>{t.signeeName}</T>
                  <T small muted>{[t.employer, t.venueName, whenLabel(t.createdAt)].filter(Boolean).join(" · ")}</T>
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
