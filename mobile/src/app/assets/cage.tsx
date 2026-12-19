import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, Segments, T } from "@/components/ui";
import { AssetScanner } from "@/components/AssetScanner";
import { api, errorText } from "@/lib/api";
import { ASSET_STATUS, assetDay, type AssetOne, type CageOut } from "@/lib/assets";
import { timeLabel } from "@/lib/format";

// The TWS tool cage (stage 11b): scan a tool's label to sign it out to yourself, or scan it again to put
// it back (with its condition: damaged or faulty goes to In repair). A workshop machine checks your
// induction first, as on the website. Below: everything signed out of the cage now.
type Cond = "good" | "damaged" | "faulty";

export default function Cage() {
  const [d, setD] = useState<CageOut | null>(null);
  const [cur, setCur] = useState<AssetOne | null>(null);
  const [cond, setCond] = useState<Cond>("good");
  const [notes, setNotes] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setD(await api<CageOut>("/api/assets/cage")); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, []);
  useFocusEffect(useCallback(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]));

  const look = async (code: string) => {
    setBusy(true); setError(null); setMsg(null);
    let ok = false;
    try { setCur(await api<AssetOne>(`/api/assets/${encodeURIComponent(code)}`)); setCond("good"); setNotes(""); ok = true; }
    catch (e) { setCur(null); setError(errorText(e)); }
    setBusy(false);
    return ok;
  };

  const a = cur?.asset ?? null;
  const holder = a?.issues[0] ?? null;
  const mineFromCage = !!holder && holder.cage && holder.userId === cur?.me;

  const signOut = async () => {
    if (!a) return;
    setBusy(true); setError(null);
    try { await api(`/api/assets/${encodeURIComponent(a.number)}/cage`, { json: {} }); setMsg(`${a.number} ${a.name} is signed out to you. Scan it again when you put it back.`); setCur(null); await load(); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const putBack = async () => {
    if (!a) return;
    if (cond !== "good" && !notes.trim()) { setError("Say what's wrong with it."); return; }
    setBusy(true); setError(null);
    try {
      await api(`/api/assets/${encodeURIComponent(a.number)}/return`, { json: { condition: cond, notes: notes.trim() || null } });
      setMsg(cond === "good" ? `${a.number} is back in the cage.` : `${a.number} is back, marked in repair: ${notes.trim()}`);
      setCur(null); await load();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const out = d?.out ?? [];
  return (
    <>
      <BackHeader title="Tool cage" />
      <Body refreshing={false} onRefresh={load}>
        {d && d.entityId == null && <Card><T>The tool cage needs The Workshop Stoke chosen in the Hub&apos;s inter-company settings (Finance). Ask the office.</T></Card>}
        <Card>
          <AssetScanner onCode={look} busy={busy} label="Scan a tool's label" />
        </Card>
        {msg && <Card><T>{msg}</T></Card>}
        {error && <ErrorText>{error}</ErrorText>}

        {a && (
          <Card>
            <Row title={`${a.number} · ${a.name}`} sub={holder ? `${holder.cage ? "Signed out of the cage by" : "With"} ${holder.userId === cur?.me ? "you" : holder.personName}` : null}
              right={<Chip tone={ASSET_STATUS[a.status]?.tone ?? "plain"}>{ASSET_STATUS[a.status]?.label ?? a.status}</Chip>}
              onPress={() => router.push(`/assets/${encodeURIComponent(a.number)}`)} />
            {mineFromCage ? (
              <>
                <Label>Putting it back</Label>
                <Segments value={cond} onChange={setCond} options={[{ value: "good", label: "Good" }, { value: "damaged", label: "Damaged" }, { value: "faulty", label: "Faulty" }]} />
                {cond !== "good" && <Field label="What's wrong with it?" value={notes} onChangeText={setNotes} multiline />}
                <Button label="Put it back in the cage" busy={busy} onPress={putBack} />
              </>
            ) : holder ? (
              <T small muted>{holder.cage ? "Someone else has it from the cage. They scan it back when they return it." : "It's issued to someone, not in the cage."}</T>
            ) : (
              <Button label="Sign it out to me" busy={busy} onPress={signOut} />
            )}
            <Button label="Scan something else" kind="secondary" onPress={() => { setCur(null); setError(null); }} />
          </Card>
        )}

        <Label>{`Out of the cage now${d ? ` (${out.length})` : ""}`}</Label>
        <Card>
          {!d && !error && <Empty>Loading…</Empty>}
          {d && !out.length && <Empty>Everything is in the cage.</Empty>}
          {out.map((o, n) => (
            <View key={o.id}>
              {n > 0 && <Divider />}
              <Row title={`${o.asset.number} · ${o.asset.name}`} sub={`${o.personName} · since ${assetDay(o.issuedAt)} ${timeLabel(o.issuedAt)}`}
                onPress={() => router.push(`/assets/${encodeURIComponent(o.asset.number)}`)} />
            </View>
          ))}
        </Card>
      </Body>
    </>
  );
}
