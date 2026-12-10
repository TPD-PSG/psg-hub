import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Segments, T } from "@/components/ui";
import { HubImage } from "@/components/HubImage";
import { api, errorText } from "@/lib/api";
import { dataUrl } from "@/lib/crew";
import { pickPhoto } from "@/lib/photo";
import { CONDITIONS, CONDITION_TONE, dayText, ITEM_KINDS, MAX_ITEM_PHOTOS, MOVE_LABEL, sizeText, whoFor, type Condition, type ItemView } from "@/lib/availability";

type Draft = { condition: Condition; conditionNote: string; position: string; notes: string; spaceId: number | null };

// One stored item (stage 7c): what it is, whose, where, its photos and its condition. Anyone with Storage can
// note its condition (marks or damage need a note), move it within its booking's spaces, and add or remove
// photos, as on the website. Needs a signal.
export default function StorageItemScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const [d, setD] = useState<ItemView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [dropping, setDropping] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<ItemView>(`/api/storage/items/${encodeURIComponent(String(code))}`);
      setD(r); setError(null); setDraft(null);
    } catch (e) { setError(errorText(e)); }
  }, [code]);
  useEffect(() => { let live = true; (async () => { if (live) await load(); })(); return () => { live = false; }; }, [load]);

  if (!d) return (<><BackHeader title="Stored item" /><Body>{error ? <ErrorText>{error}</ErrorText> : <Card><Empty>Loading…</Empty></Card>}</Body></>);
  const i = d.item;
  const base: Draft = { condition: (i.condition in CONDITIONS ? i.condition : "unchecked") as Condition, conditionNote: i.conditionNote ?? "", position: i.position ?? "", notes: i.notes ?? "", spaceId: i.spaceId };
  const f = draft ?? base;
  const set = (p: Partial<Draft>) => setDraft({ ...f, ...p });
  const changed = !!draft && JSON.stringify(draft) !== JSON.stringify(base);

  const save = async () => {
    if ((f.condition === "marked" || f.condition === "damaged") && !f.conditionNote.trim()) { setNote("Say what the marks or damage are."); return; }
    setBusy(true); setNote(null);
    try {
      await api(`/api/storage/items/${i.id}`, { method: "PATCH", json: { condition: f.condition === "unchecked" ? undefined : f.condition, conditionNote: f.conditionNote, position: f.position, notes: f.notes, ...(f.spaceId !== i.spaceId && f.spaceId ? { spaceId: f.spaceId } : {}) } });
      await load(); setNote("Saved.");
    } catch (e) { setNote(errorText(e)); }
    setBusy(false);
  };
  const addPhoto = async () => {
    const p = await pickPhoto();
    if (!p) return;
    setBusy(true); setNote(null);
    try {
      await api(`/api/storage/items/${i.id}/photos`, { method: "POST", json: { photos: [{ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }] } });
      await load(); setNote("Photo added.");
    } catch (e) { setNote(errorText(e)); }
    setBusy(false);
  };
  const dropPhoto = async (id: number) => {
    setBusy(true); setNote(null);
    try { await api(`/api/storage/item-photos/${id}`, { method: "DELETE" }); setDropping(null); await load(); setNote("Photo removed."); }
    catch (e) { setNote(errorText(e)); }
    setBusy(false);
  };

  const size = sizeText(i);
  return (
    <>
      <BackHeader title={i.code} />
      <Body onRefresh={load}>
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T bold style={{ flex: 1 }}>{i.name}</T>
            <Chip tone={i.status === "in" ? "ok" : "warn"}>{i.status === "in" ? "In storage" : "Out"}</Chip>
          </View>
          <T muted small>{[ITEM_KINDS[i.kind as keyof typeof ITEM_KINDS] ?? i.kind, i.quantity > 1 ? `× ${i.quantity}` : null, size || null, i.clientRef ? `Their label: ${i.clientRef}` : null].filter(Boolean).join(" · ")}</T>
          <Pressable onPress={() => router.push(`/storage/booking/${i.booking.id}`)} accessibilityRole="link" accessibilityHint="Opens the booking">
            <T small style={{ textDecorationLine: "underline" }}>{`${whoFor(i.booking)} · ${i.booking.number}${i.booking.production ? ` · ${i.booking.production.name}` : ""}`}</T>
          </Pressable>
          <T small>{i.space ? `In ${i.space.code}${i.position ? `, ${i.position}` : ""}` : "No space yet"}</T>
          <T small muted>{`Checked in ${dayText(i.checkedInAt.slice(0, 10))}`}</T>
        </Card>

        <Label>{`Photos (${i.photos.length} of ${MAX_ITEM_PHOTOS})`}</Label>
        <Card>
          {!i.photos.length && <Empty>No photos yet.</Empty>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {i.photos.map((p) => (
              <Pressable key={p.id} onPress={() => setDropping(dropping === p.id ? null : p.id)} accessibilityRole="button" accessibilityLabel="Photo: tap to remove it">
                <HubImage path={`/api/storage/item-photos/${p.id}`} size={100} />
              </Pressable>
            ))}
          </View>
          {dropping != null && (
            <View style={{ gap: 6 }}>
              <T small>Remove this photo from the item? It can&apos;t be got back.</T>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Button label="Remove it" kind="danger" busy={busy} onPress={() => dropPhoto(dropping)} /></View>
                <View style={{ flex: 1 }}><Button label="Keep it" kind="secondary" onPress={() => setDropping(null)} /></View>
              </View>
            </View>
          )}
          {i.photos.length > 0 && dropping == null && <T small muted>Tap a photo to remove it.</T>}
          {i.photos.length < MAX_ITEM_PHOTOS && <Button label="Take or add a photo" icon="camera" kind="secondary" busy={busy} onPress={addPhoto} />}
        </Card>

        <Label>Condition</Label>
        <Card>
          <Segments<Condition> value={f.condition} onChange={(v) => set({ condition: v })}
            options={[{ value: "good", label: "Good" }, { value: "marked", label: "Marked" }, { value: "damaged", label: "Damaged" }, ...(i.condition === "unchecked" ? [{ value: "unchecked" as Condition, label: "Not checked" }] : [])]} />
          {i.condition !== f.condition && <Chip tone={CONDITION_TONE[i.condition] ?? "plain"}>{`Was ${CONDITIONS[(i.condition in CONDITIONS ? i.condition : "unchecked") as Condition]}`}</Chip>}
          <Field label={f.condition === "marked" || f.condition === "damaged" ? "What the marks or damage are" : "Condition note (optional)"} value={f.conditionNote} onChangeText={(v) => set({ conditionNote: v })} multiline placeholder="e.g. Scuff on the top left corner, 20 cm" />
        </Card>

        <Label>Where it is</Label>
        <Card>
          {d.spaces.length > 1 && <Segments<string> value={String(f.spaceId ?? "")} onChange={(v) => set({ spaceId: Number(v) })} options={d.spaces.map((s) => ({ value: String(s.id), label: s.code }))} />}
          <Field label="Where in the space" value={f.position} onChangeText={(v) => set({ position: v })} placeholder="e.g. Back left, top shelf" />
          <Field label="Notes" value={f.notes} onChangeText={(v) => set({ notes: v })} multiline />
        </Card>
        {note && <T small>{note}</T>}
        <Button label="Save changes" icon="check" disabled={!changed} busy={busy} onPress={save} />

        <Label>History</Label>
        <Card>
          {!d.moves.length && <Empty>No moves yet.</Empty>}
          {d.moves.map((m, n) => (
            <View key={m.move.id} style={{ gap: 2 }}>
              {n > 0 && <Divider />}
              <T small bold>{`${MOVE_LABEL[m.move.direction] ?? m.move.direction} · ${dayText(m.move.date.slice(0, 10))}`}</T>
              <T small muted>{[m.move.createdBy?.name ? `by ${m.move.createdBy.name}` : null, m.move.signedBy ? `signed by ${m.move.signedBy}` : null, m.condition ? CONDITIONS[m.condition as Condition] ?? m.condition : null].filter(Boolean).join(" · ")}</T>
            </View>
          ))}
        </Card>
      </Body>
    </>
  );
}
