import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { Hazards } from "@/components/Hazards";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { staffDo } from "@/lib/staff";
import { theme } from "@/lib/theme";
import { HS_KEY, dmy, stepText, type MyHs, type PackExport, type PackView } from "@/lib/hs";

// Read and sign a show's H&S pack (stage 7i), from My H&S: who wrote, reviewed and countersigned it, then
// every risk assessment (tap to open its hazards) and method statement in it, then "I've read it". Uses
// the same Hub route as the crew app; saved for no signal.
export default function PackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<PackView>(`hs-pack-${id}`, `/api/crew-app/hs-packs/${id}`);
  const all = useSaved<PackExport>(`hs-pack-all-${id}`, `/api/crew-app/hs-packs/${id}?export=1`);
  const mine = useSaved<MyHs>(HS_KEY, null);
  const x = s.data, e = all.data;
  const [openRa, setOpenRa] = useState<number | null>(null);
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!x) return (<><BackHeader title="Show H&S pack" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const p = x.pack;
  const phase = (k: string | null) => e?.phases.find((f) => f.key === k)?.label ?? null;

  const sign = async () => {
    setBusy(true); setError(null);
    try {
      const r = await staffDo(`/api/crew-app/hs-packs/${p.id}`, "POST", {}, `Signed the ${p.show} H&S pack`);
      s.set({ ...x, me: { ...x.me, signedAt: new Date().toISOString() } });
      if (mine.data) mine.set({ ...mine.data, toSign: mine.data.toSign.map((t) => (t.key === `pack${p.id}` ? { ...t, status: "signed" } : t)) });
      setNote(r === "saved" ? "Saved: it sends when you have signal." : null);
    } catch (err) { setError(errorText(err)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Show H&S pack" />
      <Body refreshing={s.loading || all.loading} onRefresh={() => { s.refresh(); all.refresh(); }}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{`${p.show}: H&S pack`}</H2>
          <T muted>{p.company}</T>
          <T>{`Written by ${p.consultant ? `${p.consultant} (outside H&S consultant)` : p.writtenName ?? "—"}${p.writtenAt ? `, ${dmy(p.writtenAt)}` : ""}`}</T>
          <T>{`Reviewed by ${[p.reviewedName, p.competentQual].filter(Boolean).join(", ") || "—"}${p.reviewedAt ? `, ${dmy(p.reviewedAt)}` : ""}`}</T>
          <T>{`Countersigned by ${p.counterName ?? "—"}${p.counterAt ? `, ${dmy(p.counterAt)}` : ""}`}</T>
          {p.counts.files > 0 && <T small muted>It also has the consultant&apos;s RAMS: ask the production manager for a copy.</T>}
        </Card>

        <Label>{`Risk assessments (${p.counts.ras})`}</Label>
        <Card>
          {!e && <T muted>{all.error ?? "Loading…"}</T>}
          {e && e.ras.length === 0 && <Empty>None in this pack.</Empty>}
          {e?.ras.map(({ ra, bands }, i) => (
            <View key={ra.id}>
              {i > 0 && <Divider />}
              <Pressable onPress={() => setOpenRa(openRa === ra.id ? null : ra.id)} accessibilityRole="button" accessibilityState={{ expanded: openRa === ra.id }}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
                <View style={{ flex: 1 }}>
                  <T bold>{`${ra.ref} ${ra.title}`}</T>
                  <T small muted>{[phase(ra.phase), `${ra.hazards.length} hazard${ra.hazards.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</T>
                </View>
                <Feather name={openRa === ra.id ? "chevron-up" : "chevron-down"} size={20} color={theme.muted} />
              </Pressable>
              {openRa === ra.id && (<>{ra.description ? <T>{ra.description}</T> : null}<Hazards hazards={ra.hazards} bands={bands} /></>)}
            </View>
          ))}
        </Card>

        {e && e.methods.length > 0 && (<>
          <Label>{`Method statements (${e.methods.length})`}</Label>
          <Card>
            {e.methods.map(({ ms }, i) => (
              <View key={ms.id} style={{ gap: 4 }}>
                {i > 0 && <Divider />}
                <T bold>{`${ms.number}. ${ms.title}`}</T>
                {ms.steps.map((st, j) => <T key={j} small>{`${j + 1}. ${stepText(st)}`}</T>)}
                {ms.ppe ? <T small muted>{`PPE: ${ms.ppe}`}</T> : null}
              </View>
            ))}
          </Card>
        </>)}
        {p.counts.cpps > 0 && <T small muted>{`It also has ${p.counts.cpps} Construction Phase Plan${p.counts.cpps === 1 ? "" : "s"}: read them on the Hub website.`}</T>}

        <Label>Read and sign</Label>
        <Card>
          {x.me.signedAt ? <T bold>{`You signed it on ${dmy(x.me.signedAt)}. Thank you.`}</T> : (<>
            <Toggle label="I've read the H&S pack, I understand it, and I'll follow it. I'll ask if anything isn't clear." value={read} onChange={setRead} />
            <Button icon="check" label={`Sign as ${x.me.name || "me"}`} disabled={!read} busy={busy} onPress={sign} />
          </>)}
          {note && <T small muted>{note}</T>}
          {error && <ErrorText>{error}</ErrorText>}
        </Card>
      </Body>
    </>
  );
}
