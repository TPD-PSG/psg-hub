import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, T, Toggle } from "@/components/ui";
import { AssetScanner } from "@/components/AssetScanner";
import { api, errorText } from "@/lib/api";
import { assetDay, type CountScan, type CountView } from "@/lib/assets";

// One stock check (stage 11b): say where you are, then scan every label there. The Hub ticks each one
// off and says if it had it somewhere else (tick "Move it here" to put it right). The list shows what's
// still to find, place by place. Admins and keepers close it; after that, anything turning up is "Found it".
const NOT_PLACES = new Set(["Out on shows", "With people", "No location set"]);

export default function CountRound() {
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const [d, setD] = useState<CountView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [place, setPlace] = useState("");
  const [moveHere, setMoveHere] = useState(false);
  const [done, setDone] = useState<CountScan[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setD(await api<CountView>(`/api/assets/count/${cid}`)); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, [cid]);
  useEffect(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]);

  const scan = async (code: string) => {
    setBusy(true); setError(null);
    let ok = false;
    try {
      const r = await api<{ scan: CountScan }>(`/api/assets/count/${cid}`, { json: { scan: { number: code, location: place.trim() || null, moveHere } } });
      ok = r.scan.ok;
      setDone((x) => [r.scan, ...x].slice(0, 30));
      await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
    return ok;
  };

  const post = async (body: object) => {
    setBusy(true); setError(null);
    try { setD(await api<CountView>(`/api/assets/count/${cid}`, { json: body })); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const close = () => Alert.alert("Close this stock check?", "Anything not scanned by now goes down as missing and shows on the keepers' to-do list on the Hub. Scanning stops.", [
    { text: "Not yet", style: "cancel" },
    { text: "Close it", style: "destructive", onPress: () => post({ close: true }) },
  ]);

  const counting = d?.count.status === "counting";
  const places = (d?.groups ?? []).map((g) => g.name).filter((n) => !NOT_PLACES.has(n));
  const pct = d && d.expected ? Math.round((d.found / d.expected) * 100) : 0;

  return (
    <>
      <BackHeader title={d?.count.name ?? "Stock check"} />
      <Body refreshing={false} onRefresh={load}>
        {!d && !error && <Card><Empty>Loading…</Empty></Card>}
        {d && (
          <Card>
            <Row title={`${d.found} of ${d.expected} found (${pct}%)`}
              sub={[d.extra ? `${d.extra} more scanned that the Hub didn't expect` : null, counting ? `started ${assetDay(d.count.startedAt)}${d.count.startedByName ? ` by ${d.count.startedByName}` : ""}` : d.count.closedAt ? `closed ${assetDay(d.count.closedAt)}${d.count.closedByName ? ` by ${d.count.closedByName}` : ""}` : null].filter(Boolean).join(" · ")}
              right={<Chip tone={counting ? "warn" : "plain"}>{counting ? "Going" : "Closed"}</Chip>} />
          </Card>
        )}
        {error && <ErrorText>{error}</ErrorText>}

        {counting && (
          <>
            <Label>Where you are</Label>
            <Card>
              <Field label="Place" value={place} onChangeText={setPlace} placeholder="e.g. Unit 2 cage, London office" />
              {!place.trim() && places.slice(0, 8).map((p) => <Row key={p} icon="map-pin" title={p} onPress={() => setPlace(p)} />)}
              <Toggle label="Move it here" sub="If the Hub has it somewhere else, change its place to here" value={moveHere} onChange={setMoveHere} />
            </Card>
            <Label>Scan</Label>
            <Card>
              <AssetScanner onCode={scan} busy={busy} label="Scan labels here" />
              {done.map((r, n) => (
                <View key={`${r.number}-${n}`}>
                  {n === 0 && <Divider />}
                  <Row title={`${r.number}${r.name ? ` · ${r.name}` : ""}`} sub={r.message} right={<Chip tone={!r.ok ? "danger" : r.wrongPlace ? "warn" : "ok"}>{!r.ok ? "Not counted" : r.wrongPlace ? "Other place" : "Counted"}</Chip>} />
                </View>
              ))}
            </Card>
          </>
        )}

        {d && !counting && (
          <>
            <Label>{`Missing (${d.missing.filter((m) => !m.found).length})`}</Label>
            <Card>
              {!d.missing.length && <Empty>Nothing was missing.</Empty>}
              {d.missing.map((m, n) => (
                <View key={m.id}>
                  {n > 0 && <Divider />}
                  <Row title={`${m.number} · ${m.name}`} sub={m.found ? "Found since" : m.location ? `The Hub had it at ${m.location}` : null}
                    right={m.found ? <Chip tone="ok">Found</Chip> : null} />
                  {!m.found && <Button label="Found it" kind="secondary" busy={busy} onPress={() => post({ found: m.id })} />}
                </View>
              ))}
            </Card>
          </>
        )}

        {d && (
          <>
            <Label>Place by place</Label>
            <Card>
              {!d.groups.length && <Empty>Nothing on the register to count.</Empty>}
              {d.groups.map((g, n) => (
                <View key={g.name}>
                  {n > 0 && <Divider />}
                  <Row title={g.name} sub={`${g.found} of ${g.expected} found`} right={<Chip tone={g.found === g.expected ? "ok" : "plain"}>{open === g.name ? "Hide" : g.found === g.expected ? "All found" : `${g.expected - g.found} to find`}</Chip>}
                    onPress={() => setOpen(open === g.name ? null : g.name)} />
                  {open === g.name && g.items.map((i) => (
                    <T key={i.id} small muted={i.found}>{`${i.found ? "✓" : "○"} ${i.number} · ${i.name}${i.note ? ` (${i.note})` : ""}`}</T>
                  ))}
                </View>
              ))}
            </Card>
          </>
        )}

        {counting && d?.canRun && <Button label="Close the stock check" kind="danger" busy={busy} onPress={close} />}
      </Body>
    </>
  );
}
