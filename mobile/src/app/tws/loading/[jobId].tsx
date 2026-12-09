import { useState, type ReactNode } from "react";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, Row, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";

// Loading (stage 8): the build's packaged pieces in item order with weight, trailer and loading position,
// and Mark loaded. Pieces still being packaged show underneath. Needs a signal.
type ToLoad = { partId: number; itemNumber: number | null; piece: string; packed: string; weightKg: number | null; location: string | null; trailer: string | null; loadingPosition: string | null; loadedAt: string | null };
type Packages = { toLoad: ToLoad[]; totalKg: number; waiting: { id: number; label: string; left: string[] }[]; pieces: { id: number; label: string; pkg: { completedAt: string | null } | null }[] };

function Wrap({ first, children }: { first: boolean; children: ReactNode }) {
  return <>{!first && <Divider />}{children}</>;
}

export default function Loading() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const saved = useSaved<Packages>(`tws-loading-${jobId}`, `/api/build-packages/${jobId}`);
  const v = saved.data;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const load = saved.refresh;
  const setV = saved.set;

  const mark = async (t: ToLoad) => {
    setBusy(t.partId); setError(null);
    try { setV(await api<Packages>(`/api/piece-packages/${t.partId}`, { json: { action: t.loadedAt ? "unloaded" : "loaded" } })); } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const loaded = v?.toLoad.filter((t) => t.loadedAt).length ?? 0;
  const packing = v?.pieces.filter((p) => p.pkg && !p.pkg.completedAt) ?? [];
  return (
    <>
      <BackHeader title="Loading" />
      <Body onRefresh={load}>
        {(error ?? saved.error) && <ErrorText>{error ?? saved.error}</ErrorText>}
        {!v ? <Card><Empty>{saved.error ? "Couldn't load it." : "Loading…"}</Empty></Card> : (
          <>
            <Card>
              <H2>{`${loaded} of ${v.toLoad.length} loaded`}</H2>
              <T muted>{`${v.totalKg} kg packaged`}</T>
            </Card>
            <Label>To load</Label>
            <Card>
              {v.toLoad.length === 0 ? <Empty>Nothing packaged yet.</Empty> : v.toLoad.map((t, i) => (
                <Wrap key={t.partId} first={i === 0}>
                  <Row icon={t.loadedAt ? "check-circle" : "box"} title={`${t.itemNumber ? `${t.itemNumber}. ` : ""}${t.piece}`}
                    sub={[t.weightKg != null ? `${t.weightKg} kg` : null, t.trailer ? `trailer ${t.trailer}` : null, t.loadingPosition, t.location ? `in ${t.location}` : null].filter(Boolean).join(" · ") || null}
                    right={t.loadedAt ? <Chip tone="ok">Loaded</Chip> : undefined} />
                  <Button kind="secondary" label={t.loadedAt ? "Not loaded after all" : "Mark loaded"} busy={busy === t.partId} onPress={() => mark(t)} />
                </Wrap>
              ))}
            </Card>
            {packing.length + v.waiting.length > 0 && (
              <>
                <Label>Not packaged yet</Label>
                <Card>
                  {[...packing.map((p) => ({ id: p.id, label: p.label, sub: "Being packaged" })), ...v.waiting.map((w) => ({ id: w.id, label: w.label, sub: `Waiting on ${w.left.join(", ")}` }))].map((p, i) => (
                    <Wrap key={p.id} first={i === 0}><Row icon="clock" title={p.label} sub={p.sub} /></Wrap>
                  ))}
                </Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
