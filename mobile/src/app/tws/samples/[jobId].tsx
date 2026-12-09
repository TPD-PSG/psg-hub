import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, T } from "@/components/ui";
import { HubImage } from "@/components/HubImage";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { formWith, pickPhoto } from "@/lib/photo";

// Scenic samples (stage 8): each sample's rounds, the designer's answers and the photos. The scenic team
// (and staff) add photos to the round being made; other build leads see what's been sent. The method stays
// in the workshop. Needs a signal.
type Img = { id: number; caption: string | null; url: string; round?: number };
type Round = { round: number; sentAt: string | null; respondedAt: string | null; respondedBy: string | null; outcome: string | null; feedback: string | null; images?: Img[] };
type Sample = { id: number; name: string; status: string; statusLabel?: string; round: number; maxRounds: number; method?: string | null; recipe?: string | null; part?: { label: string } | null; piece?: string | null; images?: Img[]; rounds: Round[] };
type View_ = { samples: Sample[]; canEdit: boolean };
const STATUS: Record<string, string> = { draft: "Being made", with_designer: "With the designer", feedback: "Next round", more_asked: "More rounds asked for", approved: "Approved" };

function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}

export default function Samples() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const saved = useSaved<View_>(`tws-samples-${jobId}`, `/api/build-samples/${jobId}`);
  const v = saved.data;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = saved.refresh;

  const add = async (s: Sample) => {
    const p = await pickPhoto();
    if (!p) return;
    setBusy(s.id); setError(null);
    try { await api(`/api/samples/${s.id}/images`, { form: formWith({}, p, "images") }); await load(); } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Samples" />
      <Body onRefresh={load}>
        {(error ?? saved.error) && <ErrorText>{error ?? saved.error}</ErrorText>}
        {!v ? <Card><Empty>{saved.error ? "Couldn't load the samples." : "Loading…"}</Empty></Card> : v.samples.length === 0 ? <Card><Empty>No samples on this build yet.</Empty></Card> : v.samples.map((s) => {
          const images = s.images ?? s.rounds.flatMap((r) => (r.images ?? []).map((i) => ({ ...i, round: r.round })));
          const now = images.filter((i) => i.round === s.round);
          const answered = s.rounds.filter((r) => r.respondedAt);
          const last = answered[answered.length - 1] ?? answered[0];
          return (
            <Card key={s.id}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <H2>{s.name}</H2>
                <Chip tone={s.status === "approved" ? "ok" : s.status === "with_designer" ? "warn" : "plain"}>{s.statusLabel ?? STATUS[s.status] ?? s.status}</Chip>
              </View>
              <T small muted>{[s.part?.label ?? s.piece, `round ${s.round} of ${s.maxRounds}`].filter(Boolean).join(" · ")}</T>
              {last?.feedback && <Wrap first><T><T bold>Designer: </T>{last.feedback}</T><T small muted>{last.respondedBy ?? ""}</T></Wrap>}
              {s.method && v.canEdit && <><Divider /><T small><T small bold>Method (workshop only): </T>{s.method}</T></>}
              {(now.length ? now : images.slice(-4)).length > 0 && (
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  {(now.length ? now : images.slice(-4)).map((i) => <HubImage key={i.id} path={i.url} />)}
                </View>
              )}
              {v.canEdit && s.status !== "approved" && s.status !== "with_designer" && <Button kind="secondary" icon="camera" label="Add a photo to this round" busy={busy === s.id} onPress={() => add(s)} />}
            </Card>
          );
        })}
      </Body>
    </>
  );
}
