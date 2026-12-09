import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, Field, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";

// Crew chief: rate your crew on this job, 1 to 5 with a note. You only see the ratings you gave.
type Person = { pickId: number; name: string; role: string; mine: { score: number; note: string | null } | null };
const LEVELS = ["Poor", "Below what we need", "Good", "Very good", "Excellent"];

export default function RateCrew() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<{ people: Person[] }>(`crew-rate-${id}`, `/api/crew-app/shifts/${id}/ratings`);
  const [open, setOpen] = useState<number | null>(null);
  const [f, setF] = useState({ score: "3", note: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (p: Person) => {
    setBusy(true); setError(null);
    try { s.set(await api<{ people: Person[] }>(`/api/crew-app/shifts/${id}/ratings`, { json: { pickId: p.pickId, score: Number(f.score), note: f.note } })); setOpen(null); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  return (
    <>
      <BackHeader title="Rate your crew" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <T muted>Only you and the office see your ratings. Nobody else&apos;s are shown here.</T>
        <Card>
          {!s.data ? <Empty>{s.error ?? "Loading…"}</Empty> : s.data.people.length === 0 ? <Empty>Nobody to rate on this job.</Empty> : s.data.people.map((p, i) => (
            <View key={p.pickId} style={{ gap: 8 }}>
              {i > 0 && <Divider />}
              <Row title={p.name} sub={`${p.role}${p.mine ? ` · you said ${LEVELS[p.mine.score - 1]}` : ""}`} onPress={() => { setOpen(open === p.pickId ? null : p.pickId); setF({ score: String(p.mine?.score ?? 3), note: p.mine?.note ?? "" }); setError(null); }} />
              {open === p.pickId && (
                <View style={{ gap: 8 }}>
                  <Segments value={f.score} onChange={(v) => setF({ ...f, score: v })} options={[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))} />
                  <T small muted>{f.score}: {LEVELS[Number(f.score) - 1]}</T>
                  <Field label="Note (optional)" value={f.note} onChangeText={(v) => setF({ ...f, note: v })} multiline maxLength={500} />
                  <ErrorText>{error}</ErrorText>
                  <Button label="Save" onPress={() => save(p)} busy={busy} />
                </View>
              )}
            </View>
          ))}
        </Card>
      </Body>
    </>
  );
}
