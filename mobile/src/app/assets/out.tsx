import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T } from "@/components/ui";
import { AssetScanner } from "@/components/AssetScanner";
import { api, errorText } from "@/lib/api";
import { assetDay, type OutPage, type ScanResult } from "@/lib/assets";

// Company kit out on a show and back (stage 11b): pick the show (or type another site), then scan each
// label; each scan goes straight to the Hub and says what happened. At the get-out, scan it back.
// Opened from a show's page it's set to that show and lists that show's kit. Needs a signal.
export default function AssetsOut() {
  const { show } = useLocalSearchParams<{ show?: string }>();
  const fixedShow = show && Number(show) > 0 ? Number(show) : null;
  const [d, setD] = useState<OutPage | null>(null);
  const [mode, setMode] = useState<"out" | "back">("out");
  const [showId, setShowId] = useState<number | null>(fixedShow);
  const [find, setFind] = useState("");
  const [site, setSite] = useState("");
  const [dueBack, setDueBack] = useState("");
  const [notes, setNotes] = useState("");
  const [done, setDone] = useState<ScanResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setD(await api<OutPage>(`/api/assets/out${fixedShow ? `?show=${fixedShow}` : ""}`)); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, [fixedShow]);
  useEffect(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]);

  const chosen = d?.shows.find((s) => s.id === showId) ?? null;
  const ready = mode === "back" || !!showId || !!site.trim();

  const scan = async (code: string) => {
    if (!ready) { setError("Pick the show, or type where it's going, first."); return false; }
    setBusy(true); setError(null);
    let ok = false;
    try {
      const body = mode === "out"
        ? { action: "out", numbers: [code], ...(showId ? { productionId: showId } : { site: site.trim() }), dueBack: dueBack || null }
        : { action: "back", numbers: [code], notes: notes.trim() || null };
      const r = await api<{ results: ScanResult[] }>("/api/assets/out", { json: body });
      const res = r.results[0] ?? { number: code, ok: false, message: "No answer from the Hub" };
      ok = res.ok;
      setDone((x) => [res, ...x].slice(0, 30));
      await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
    return ok;
  };

  const matches = find.trim().length >= 2 ? (d?.shows ?? []).filter((s) => s.name.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 8) : [];
  const rows = d?.out ?? [];
  const outNow = rows.filter((r) => !r.backAt);
  const backRows = rows.filter((r) => r.backAt);

  return (
    <>
      <BackHeader title={fixedShow && chosen ? `Kit out: ${chosen.name}` : "Kit out on shows"} />
      <Body refreshing={false} onRefresh={load}>
        <Card>
          <Segments value={mode} onChange={(v) => { setMode(v); setDone([]); }} options={[{ value: "out", label: "Send out" }, { value: "back", label: "Scan back" }]} />
          {mode === "out" ? (
            <>
              {chosen ? (
                <Row icon="film" title={chosen.name} sub={[chosen.startDate && chosen.endDate ? `${assetDay(chosen.startDate)} to ${assetDay(chosen.endDate)}` : null, "Kit goes out to this show"].filter(Boolean).join(" · ")}
                  right={fixedShow ? null : <Chip>Change</Chip>} onPress={fixedShow ? undefined : () => { setShowId(null); setFind(""); }} />
              ) : (
                <>
                  <Field label="Which show?" value={find} onChangeText={(v) => { setFind(v); }} placeholder="Type part of the show's name" autoCorrect={false} />
                  {matches.map((s) => (
                    <Row key={s.id} title={s.name} sub={s.startDate ? assetDay(s.startDate) : null} onPress={() => { setShowId(s.id); setSite(""); }} />
                  ))}
                  {find.trim().length >= 2 && !matches.length && <T small muted>No show by that name on the Hub.</T>}
                  <Field label="Or somewhere else" value={site} onChangeText={setSite} placeholder="e.g. London office, a site visit" />
                </>
              )}
              <DateField label="Due back (optional)" value={dueBack} onChange={setDueBack} minimum={new Date()} />
              <T small muted>{showId ? "Left empty, it's due back on the show's last day." : "Left empty, it has no due-back date."}</T>
              {!!dueBack && <Button label="Clear the date" kind="secondary" onPress={() => setDueBack("")} />}
            </>
          ) : (
            <Field label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="Anything to note when it came back" />
          )}
        </Card>

        <Label>{mode === "out" ? "Scan it out" : "Scan it back"}</Label>
        <Card>
          {mode === "out" && !ready ? <T muted>Pick the show, or type where it&apos;s going, then scan.</T>
            : <AssetScanner onCode={scan} busy={busy} label={mode === "out" ? "Scan labels to send out" : "Scan labels coming back"} />}
          {error && <ErrorText>{error}</ErrorText>}
          {done.map((r, n) => (
            <View key={`${r.number}-${n}`}>
              {n === 0 && <Divider />}
              <Row title={`${r.number}${r.name ? ` · ${r.name}` : ""}`} sub={r.message} right={<Chip tone={r.ok ? "ok" : "danger"}>{r.ok ? "Done" : "Not done"}</Chip>} />
            </View>
          ))}
        </Card>

        <Label>{fixedShow ? `Out on this show (${outNow.length})` : `Out now (${outNow.length})`}</Label>
        <Card>
          {!d && !error && <Empty>Loading…</Empty>}
          {d && !outNow.length && <Empty>{fixedShow ? "No company kit is out on this show." : "No company kit is out on shows."}</Empty>}
          {outNow.map((r, n) => (
            <View key={r.id}>
              {n > 0 && <Divider />}
              <Row title={`${r.asset.number} · ${r.asset.name}`}
                sub={[fixedShow ? null : r.where, `out ${assetDay(r.outAt)}${r.outByName ? ` by ${r.outByName}` : ""}`, r.dueBack ? `due back ${assetDay(r.dueBack)}` : null].filter(Boolean).join(" · ")}
                right={r.overdue ? <Chip tone="danger">Overdue</Chip> : null}
                onPress={() => router.push(`/assets/${encodeURIComponent(r.asset.number)}`)} />
            </View>
          ))}
        </Card>
        {fixedShow && backRows.length > 0 && (
          <>
            <Label>{`Back from this show (${backRows.length})`}</Label>
            <Card>
              {backRows.map((r, n) => (
                <View key={r.id}>
                  {n > 0 && <Divider />}
                  <Row title={`${r.asset.number} · ${r.asset.name}`} sub={[`back ${assetDay(r.backAt!)}${r.backByName ? ` by ${r.backByName}` : ""}`, r.backNotes].filter(Boolean).join(" · ")} />
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
