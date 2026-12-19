import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Image } from "expo-image";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, Toggle } from "@/components/ui";
import { HubImage } from "@/components/HubImage";
import { api, errorText } from "@/lib/api";
import { dataUrl } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { isoDay, timeLabel } from "@/lib/format";
import { ASSET_STATUS, ASSET_TYPES, CHECK_STATUS, assetDay, company, makeModel, whereText, type AssetCheck, type AssetOne, type MyKit } from "@/lib/assets";

type Panel = null | { kind: "check"; checkId: number } | { kind: "fault" } | { kind: "loss" };
const GONE = ["disposed", "moved"];

// One asset (stage 11a, 19 Dec 2026), by its A- number (what its label holds): what it is, who has it or
// where it is, its checks, photos and history. Sign for it when it's been issued to you (with the use
// policy and your saved signature); log a check's result; report a fault or that it's lost or stolen;
// add photos. All through the Hub's own Assets routes, so it needs a signal.
export default function AssetScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const [d, setD] = useState<AssetOne | null>(null);
  const [checks, setChecks] = useState<AssetCheck[] | null>(null);
  const [policy, setPolicy] = useState<MyKit["policy"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [allHistory, setAllHistory] = useState(false);

  const load = useCallback(async () => {
    try {
      const [one, c] = await Promise.all([api<AssetOne>(`/api/assets/${encodeURIComponent(code)}`), api<{ checks: AssetCheck[] }>(`/api/assets/${encodeURIComponent(code)}/checks`)]);
      setD(one); setChecks(c.checks); setError(null);
      const h = one.asset.issues[0];
      if (h && h.userId === one.me && !h.signedAt && !h.cage) setPolicy((await api<MyKit>("/api/assets/mine")).policy);
    } catch (e) { setError(errorText(e)); }
  }, [code]);
  useEffect(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]);

  const run = async (go: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(null); setNote(null);
    try { await go(); setPanel(null); await load(); setNote(done); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const a = d?.asset;
  const holder = a?.issues[0];
  const mineToSign = !!(a && holder && holder.userId === d?.me && !holder.signedAt && !holder.cage);
  const open = !!a && !GONE.includes(a.status);
  const photos = (a?.files ?? []).filter((f) => f.mime.startsWith("image/"));
  const events = d?.events ?? [];

  const addPhoto = async () => {
    if (!a) return;
    const p = await pickPhoto();
    if (!p) return;
    await run(async () => api(`/api/assets/${a.id}/files`, { method: "POST", json: { files: [{ name: p.name, dataUrl: await dataUrl(p.uri, p.type), kind: "photo" }] } }), "Photo added.");
  };

  return (
    <>
      <BackHeader title={a ? a.number : "Asset"} />
      <Body refreshing={false} onRefresh={load}>
        {error && <ErrorText>{error}</ErrorText>}
        {note && <Card><T>{note}</T></Card>}
        {!a ? (!error && <Card><Empty>Loading…</Empty></Card>) : (
          <>
            <Card>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <T bold style={{ flex: 1, fontSize: 18 }}>{a.name}</T>
                <Chip tone={ASSET_STATUS[a.status]?.tone ?? "plain"}>{ASSET_STATUS[a.status]?.label ?? a.status}</Chip>
              </View>
              <T muted>{[ASSET_TYPES[a.type] ?? a.type, makeModel(a), company(a.entity)].filter(Boolean).join(" · ")}</T>
              {a.serial && <T small muted>{`Serial ${a.serial}`}</T>}
              {whereText(a) && <T>{whereText(a)}</T>}
              {holder?.dueBack && <T small muted>{`Back by ${assetDay(holder.dueBack)}`}</T>}
              {a.outs[0]?.dueBack && <T small muted>{`Due back ${assetDay(a.outs[0].dueBack)}`}</T>}
              {a.warrantyEnd && <T small muted>{`Warranty ${new Date(a.warrantyEnd) > new Date() ? "until" : "ended"} ${assetDay(a.warrantyEnd)}`}</T>}
              {a.notes && <T small>{a.notes}</T>}
            </Card>

            {mineToSign && holder && <SignFor issueId={holder.id} policy={policy} onDone={async () => { await load(); setNote("Signed. It's yours to look after under the use policy."); }} />}

            <Label>{`Checks${checks ? ` (${checks.length})` : ""}`}</Label>
            <Card>
              {!checks && <Empty>Loading…</Empty>}
              {checks && !checks.length && <Empty>No checks set up for this one.</Empty>}
              {(checks ?? []).map((c, n) => (
                <View key={c.id} style={{ gap: 6 }}>
                  {n > 0 && <Divider />}
                  <Row title={c.name} sub={[c.due ? `Due ${assetDay(c.due)}` : null, c.records[0] ? `Last ${assetDay(c.records[0].doneAt)}: ${c.records[0].passed ? "passed" : "failed"}` : null, `every ${c.intervalMonths} month${c.intervalMonths === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
                    right={<Chip tone={CHECK_STATUS[c.status]?.tone ?? "plain"}>{CHECK_STATUS[c.status]?.label ?? c.status}</Chip>} />
                  {open && (panel?.kind === "check" && panel.checkId === c.id
                    ? <CheckForm busy={busy} onCancel={() => setPanel(null)} onSave={(b) => run(() => api(`/api/asset-checks/${c.id}/records`, { method: "POST", json: b }), `${c.name}: result saved.`)} />
                    : <Button label="Log a result" kind="secondary" icon="check-circle" disabled={busy} onPress={() => setPanel({ kind: "check", checkId: c.id })} />)}
                </View>
              ))}
            </Card>

            {open && (
              <>
                <Label>Something wrong?</Label>
                <Card>
                  {panel?.kind === "fault" ? (
                    <FaultForm busy={busy} onCancel={() => setPanel(null)} onSave={(b) => run(() => api(`/api/assets/${a.id}/care`, { method: "POST", json: { repair: b } }), "Fault reported. It's marked in repair on the register.")} />
                  ) : panel?.kind === "loss" ? (
                    <LossForm busy={busy} onCancel={() => setPanel(null)} onSave={(b) => run(() => api(`/api/assets/${a.id}/care`, { method: "POST", json: { loss: b } }), "Reported. It's marked lost or stolen on the register, with the next steps for the keepers and directors.")} />
                  ) : (
                    <>
                      {a.status !== "repair" && <Button label="Report a fault" kind="secondary" icon="tool" onPress={() => setPanel({ kind: "fault" })} />}
                      {a.status !== "lost" && <Button label="Report it lost or stolen" kind="danger" icon="alert-triangle" onPress={() => setPanel({ kind: "loss" })} />}
                      {a.status === "repair" && <T small muted>It&apos;s in repair: the keepers update the repair in the Hub.</T>}
                    </>
                  )}
                </Card>
              </>
            )}

            <Label>{`Photos${photos.length ? ` (${photos.length})` : ""}`}</Label>
            <Card>
              {!photos.length && <Empty>No photos yet.</Empty>}
              {photos.length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  {photos.map((p) => <HubImage key={p.id} path={`/api/asset-files/${p.id}`} size={100} />)}
                </View>
              )}
              {open && <Button label="Add a photo" kind="secondary" icon="camera" busy={busy} onPress={addPhoto} />}
            </Card>

            <Label>History</Label>
            <Card>
              {!events.length && <Empty>Nothing yet.</Empty>}
              {events.slice(0, allHistory ? 200 : 8).map((e, n) => (
                <View key={e.id}>
                  {n > 0 && <Divider />}
                  <T>{e.text}</T>
                  <T small muted>{[`${assetDay(e.at)} ${timeLabel(e.at)}`, e.userName].filter(Boolean).join(" · ")}</T>
                </View>
              ))}
              {events.length > 8 && <Button label={allHistory ? "Show less" : `Show all ${events.length}`} kind="secondary" onPress={() => setAllHistory(!allHistory)} />}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}

/** Sign for kit issued to you: read the use policy, tick to agree, and sign with your saved signature. */
function SignFor({ issueId, policy, onDone }: { issueId: number; policy: MyKit["policy"] | null; onDone: () => Promise<void> }) {
  const [agreed, setAgreed] = useState(false);
  const [sig, setSig] = useState<string | null | undefined>(undefined);
  const [showPolicy, setShowPolicy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadSig = async () => {
    setBusy(true); setError(null);
    try { setSig((await api<{ png: string | null }>("/api/me/signature")).png); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const sign = async () => {
    setBusy(true); setError(null);
    try { await api(`/api/asset-issues/${issueId}/sign`, { method: "POST", json: { signature: sig, agreed } }); await onDone(); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  return (
    <>
      <Label>Sign for it</Label>
      <Card>
        <T>{`This has been issued to you. Read the use policy${policy ? ` (version ${policy.version})` : ""}, then sign to say you have it and will look after it.`}</T>
        {policy && <Button label={showPolicy ? "Hide the use policy" : "Read the use policy"} kind="secondary" icon="file-text" onPress={() => setShowPolicy(!showPolicy)} />}
        {showPolicy && policy && <T small>{policy.text}</T>}
        <Toggle label="I agree to the use policy" value={agreed} onChange={setAgreed} />
        {sig === undefined ? <Button kind="secondary" icon="edit" label="Use my saved signature" busy={busy} onPress={loadSig} />
          : sig === null ? <T small muted>You haven&apos;t saved a signature yet. Add one on My Profile in the Hub (draw it or upload it once), then come back here.</T>
            : <Image source={{ uri: sig }} style={{ width: "100%", height: 90, backgroundColor: "#FFFFFF" }} contentFit="contain" accessibilityLabel="Your saved signature" />}
        {error && <ErrorText>{error}</ErrorText>}
        <Button label="Sign for it" icon="check" busy={busy} disabled={!agreed || !sig} onPress={sign} />
      </Card>
    </>
  );
}

function CheckForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [passed, setPassed] = useState<"yes" | "no" | "">("");
  const [doneAt, setDoneAt] = useState(isoDay(new Date()));
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const save = async () => onSave({ passed: passed === "yes", doneAt, notes, ...(photo ? { certificate: { name: photo.name, dataUrl: await dataUrl(photo.uri, photo.type) } } : {}) });
  return (
    <View style={{ gap: 8 }}>
      <Segments<"yes" | "no" | ""> value={passed} onChange={setPassed} options={[{ value: "yes", label: "Passed" }, { value: "no", label: "Failed" }]} />
      <DateField label="Done on" value={doneAt} onChange={setDoneAt} />
      <Field label={passed === "no" ? "What failed" : "Notes (optional)"} value={notes} onChangeText={setNotes} multiline />
      <Button label={photo ? "Photo or certificate added (change it)" : "Add a photo or certificate"} kind="secondary" icon="camera" onPress={async () => setPhoto(await pickPhoto(true))} />
      {passed === "no" && <T small muted>A failed check shows it as &ldquo;don&apos;t use&rdquo; on the Assets and H&amp;S check lists until it passes.</T>}
      <Button label="Save the result" busy={busy} disabled={!passed || (passed === "no" && !notes.trim())} onPress={save} />
      <Button label="Cancel" kind="secondary" onPress={onCancel} />
    </View>
  );
}

function FaultForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [fault, setFault] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <Field label="What's wrong with it" value={fault} onChangeText={setFault} multiline />
      <Field label="Anything else (optional)" value={notes} onChangeText={setNotes} multiline />
      <T small muted>It&apos;s marked in repair on the register, and the Hub checks whether it&apos;s under warranty.</T>
      <Button label="Report the fault" busy={busy} disabled={!fault.trim()} onPress={() => onSave({ fault, notes })} />
      <Button label="Cancel" kind="secondary" onPress={onCancel} />
    </View>
  );
}

function LossForm({ busy, onSave, onCancel }: { busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [kind, setKind] = useState<"lost" | "stolen" | "">("");
  const [details, setDetails] = useState("");
  const [place, setPlace] = useState("");
  const [happenedAt, setHappenedAt] = useState(isoDay(new Date()));
  const [personal, setPersonal] = useState<"yes" | "no" | "">("");
  const [policeRef, setPoliceRef] = useState("");
  const ready = !!kind && !!details.trim() && !!personal;
  const send = () => Alert.alert(`Report it ${kind}?`, "It comes off anyone's kit and shows as lost or stolen on the register, with the next steps for the keepers and directors.", [
    { text: "Not yet", style: "cancel" },
    { text: "Report it", style: "destructive", onPress: () => onSave({ kind, details, place, happenedAt, personalData: personal === "yes", policeRef }) },
  ]);
  return (
    <View style={{ gap: 8 }}>
      <Segments<"lost" | "stolen" | ""> value={kind} onChange={setKind} options={[{ value: "lost", label: "Lost" }, { value: "stolen", label: "Stolen" }]} />
      <Field label="What happened" value={details} onChangeText={setDetails} multiline />
      <Field label="Where (optional)" value={place} onChangeText={setPlace} />
      <DateField label="When" value={happenedAt} onChange={setHappenedAt} />
      <T bold>Could personal data have been on it?</T>
      <T small muted>Emails, files or logins on a laptop or phone. If yes, it should be locked and wiped, and a director decides within 72 hours whether to tell the ICO.</T>
      <Segments<"yes" | "no" | ""> value={personal} onChange={setPersonal} options={[{ value: "yes", label: "Yes, or not sure" }, { value: "no", label: "No" }]} />
      {kind === "stolen" && <Field label="Police crime reference (optional)" value={policeRef} onChangeText={setPoliceRef} autoCapitalize="characters" />}
      <Button label="Report it" kind="danger" busy={busy} disabled={!ready} onPress={send} />
      <Button label="Cancel" kind="secondary" onPress={onCancel} />
    </View>
  );
}
