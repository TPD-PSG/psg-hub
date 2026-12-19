import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { assetDay, type CountList, type CountSummary } from "@/lib/assets";

// Stock checks (stage 11b): the yearly count before the March year end. Anyone on the staff scans in a
// check that's going; admins and the asset keepers start and close one, as on the website.
export default function Counts() {
  const [d, setD] = useState<CountList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [entity, setEntity] = useState("all");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setD(await api<CountList>("/api/assets/count")); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, []);
  useFocusEffect(useCallback(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]));

  const going = d?.list.find((c) => c.status === "counting") ?? null;
  const companyName = (c: CountSummary) => (c.entityId ? d?.companies.find((x) => x.id === c.entityId)?.name ?? null : (d?.companies.length ?? 0) > 1 ? "Both companies" : null);

  const start = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ count: { id: number } }>("/api/assets/count", { json: { name: name.trim() || undefined, entityId: entity === "all" ? null : Number(entity) } });
      router.push(`/assets/count/${r.count.id}`);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Stock check" />
      <Body refreshing={false} onRefresh={load}>
        {going ? (
          <Card>
            <T bold>{going.name}</T>
            <T small muted>{[companyName(going), `started ${assetDay(going.startedAt)}${going.startedByName ? ` by ${going.startedByName}` : ""}`].filter(Boolean).join(" · ")}</T>
            <Button label="Scan in this check" icon="maximize" onPress={() => router.push(`/assets/count/${going.id}`)} />
          </Card>
        ) : (
          <Card>
            {!d ? <Empty>Loading…</Empty> : <T>No stock check is going at the moment.</T>}
            {d?.canRun && (
              <>
                <Field label="Name (optional)" value={name} onChangeText={setName} placeholder="e.g. Stock check March 2027" />
                {d.companies.length > 1 && (
                  <Segments value={entity} onChange={setEntity} options={[{ value: "all", label: "Both" }, ...d.companies.map((c) => ({ value: String(c.id), label: c.name }))]} />
                )}
                <Button label="Start a stock check" busy={busy} onPress={start} />
              </>
            )}
            {d && !d.canRun && <T small muted>Admins and the asset keepers start a stock check. You can scan in one once it&apos;s going.</T>}
          </Card>
        )}
        {error && <ErrorText>{error}</ErrorText>}

        {!!d?.list.filter((c) => c.status === "closed").length && (
          <>
            <Label>Earlier checks</Label>
            <Card>
              {d.list.filter((c) => c.status === "closed").map((c, n) => (
                <View key={c.id}>
                  {n > 0 && <Divider />}
                  <Row title={c.name} sub={[companyName(c), c.closedAt ? `closed ${assetDay(c.closedAt)}` : null].filter(Boolean).join(" · ")} right={<Chip>Closed</Chip>} onPress={() => router.push(`/assets/count/${c.id}`)} />
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
