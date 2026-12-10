import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { PACK_STATUSES, packHtml, packKey, shiftWho, who, type InfoPack } from "@/lib/pack";
import { PICK_LABEL, peopleKey, planKey, type People, type PlanView } from "@/lib/staff";

// A crew booking's info pack (stage 7h), as the website's: where to go and who to ask, the schedule, the
// crew, hotels we've booked and kit. Change what to wear and the notes; save or share the PDF (made on the
// phone); send it to booked people, who get an email with the PDF and their link and move to Sheet sent.
// Sending needs signal.
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function PackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pk = useSaved<InfoPack>(packKey(id), `/api/crew/plans/${id}/pack`);
  const p = useSaved<PlanView>(planKey(id), `/api/crew/plans/${id}`);
  const k = useSaved<People>(peopleKey(id), `/api/crew/plans/${id}/people`);
  // A saved copy from an older app version may not have the schedule: wait for the fresh one
  const pack = pk.data && Array.isArray(pk.data.days) ? pk.data : null, canEdit = !!p.data?.canEdit, cancelled = p.data?.plan.status === "cancelled";
  // What to wear and notes: the saved values until changed here
  const [draft, setDraft] = useState<{ wear: string; notes: string } | null>(null);
  const form = draft ?? { wear: pack?.wear ?? "", notes: pack?.notes ?? "" };
  const edit = (patch: Partial<typeof form>) => setDraft({ ...form, ...patch });
  const [tick, setTick] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<"save" | "send" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const booked = (k.data?.picks ?? []).filter((x) => PACK_STATUSES.includes(x.status));
  const roleOf = (roleId: string) => p.data?.plan.content.roles.find((r) => r.id === roleId)?.role ?? "";

  const save = async () => {
    setBusy("save"); setError(null); setDone(null);
    try {
      await api(`/api/crew/plans/${id}`, { method: "PUT", json: { wear: form.wear, notes: form.notes } });
      const fresh = await api<InfoPack>(`/api/crew/plans/${id}/pack`);
      pk.set(fresh); setDraft(null); setDone("Saved.");
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const share = async () => {
    if (!pack) return;
    setBusy("pdf"); setError(null);
    try {
      const { uri } = await Print.printToFileAsync({ html: packHtml(pack) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Crew info pack" });
      else setError("This phone can't share files.");
    } catch { setError("Couldn't make the PDF. Try again."); }
    setBusy(null);
  };
  const send = async () => {
    setBusy("send"); setError(null); setDone(null);
    try {
      // Always the latest pack, so the PDF matches what's on the booking now
      const fresh = await api<InfoPack>(`/api/crew/plans/${id}/pack`);
      pk.set(fresh);
      const file = await Print.printToFileAsync({ html: packHtml(fresh), base64: true });
      if (!file.base64) throw new Error("Couldn't make the PDF on this phone.");
      const r = await api<People & { sent: { id: number; channel: string }[]; skipped: string[] }>(`/api/crew/plans/${id}/pack`, { json: { pickIds: [...tick], pdf: file.base64 } });
      k.set({ ...k.data!, picks: r.picks, places: r.places, pos: r.pos ?? k.data?.pos ?? [] });
      setTick(new Set());
      const none = r.sent.filter((x) => x.channel === "none").length;
      setDone([`Info pack sent to ${r.sent.length}.`, r.skipped.length ? `Not sent to ${r.skipped.join(", ")} (not booked yet).` : "",
        none ? `${none} couldn't be reached by email or the Hub: share the PDF with them yourself.` : ""].filter(Boolean).join(" "));
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Crew info pack" />
      <Body refreshing={pk.loading && !!pack} onRefresh={() => { pk.refresh(); k.refresh(); }}>
        <SavedLine online={pk.online} savedAt={pk.savedAt} error={pk.error} />
        {!pack ? <Card><Empty>{pk.loading ? "Loading…" : "This booking's info pack isn't there."}</Empty></Card> : (
          <>
            <Card>
              <H2>{pack.title}</H2>
              <T muted>{[pack.number, pack.dates].filter(Boolean).join(" · ")}</T>
              {pack.cancelled && <Chip tone="danger">This job has been cancelled</Chip>}
              {pack.where && <T>{pack.where}</T>}
              {pack.chief && <T small>Crew chief: {who(pack.chief)}</T>}
              {pack.pm && <T small>PM: {who(pack.pm)}</T>}
              <T small muted>Office: {pack.company}{pack.companyPhone ? `, ${pack.companyPhone}` : ""}</T>
            </Card>

            <Label>For the crew</Label>
            <Card>
              {canEdit && !cancelled ? (
                <>
                  <Field label="What to wear" value={form.wear} onChangeText={(v) => edit({ wear: v })} placeholder="e.g. Blacks, steel toe caps" />
                  <Field label="Notes" value={form.notes} onChangeText={(v) => edit({ notes: v })} placeholder="e.g. Park in the NCP, stage door on King St" multiline style={{ minHeight: 90, textAlignVertical: "top" }} />
                  <Button icon="check" label="Save" onPress={save} busy={busy === "save"} disabled={!draft || !!busy} />
                </>
              ) : (
                <>
                  <T><T bold>What to wear: </T>{pack.wear ?? "Not said"}</T>
                  {pack.notes ? <T>{pack.notes}</T> : <T muted>No notes.</T>}
                </>
              )}
            </Card>

            <ErrorText>{error}</ErrorText>
            {done && <Card><T>{done}</T></Card>}

            <Label>Send</Label>
            <Card>
              <Button kind="secondary" icon="share" label="Save or share the PDF" onPress={share} busy={busy === "pdf"} disabled={!!busy || !!draft} />
              {draft && <T small muted>Save your changes first.</T>}
              {canEdit && !cancelled && (
                booked.length === 0 ? <T muted>Nobody&apos;s confirmed yet. Confirm people on the booking, then send them the pack.</T> : (
                  <>
                    <T small muted>Tick who to send it to. Each gets an email with the PDF and their link, and a notification if they have the app; anyone confirmed moves to Sheet sent.</T>
                    {booked.map((x) => (
                      <Toggle key={x.id} label={x.name} sub={`${roleOf(x.roleId)} · ${PICK_LABEL[x.status] ?? x.status}`} value={tick.has(x.id)}
                        onChange={(v) => setTick((t) => { const n = new Set(t); if (v) n.add(x.id); else n.delete(x.id); return n; })} />
                    ))}
                    <Button icon="send" label="Send the info pack" onPress={send} busy={busy === "send"} disabled={!tick.size || !!busy || !!draft} />
                  </>
                )
              )}
            </Card>

            <Label>Schedule</Label>
            <Card>
              {!pack.days.length ? <T muted>The schedule is to follow.</T> : pack.days.map((d, i) => (
                <View key={i} style={{ gap: 4 }}>
                  {i > 0 && <Divider />}
                  <T bold>{d.date ? day(d.date) : "Day"}{d.label ? ` · ${d.label}` : ""}</T>
                  {d.shifts.map((s, j) => (
                    <View key={j} style={{ gap: 1 }}>
                      <T>{s.role}{s.count > 1 ? ` ×${s.count}` : ""}: {s.times}</T>
                      <T small muted>{[shiftWho(s), s.notes, s.kit ? `Kit: ${s.kit}` : null].filter(Boolean).join(" · ")}</T>
                    </View>
                  ))}
                </View>
              ))}
            </Card>

            <Label>{`Crew (${pack.crew.length})`}</Label>
            <Card>
              {!pack.crew.length ? <T muted>Crew to be confirmed.</T> : pack.crew.map((c, i) => (
                <View key={i} style={{ gap: 1 }}>
                  {i > 0 && <Divider />}
                  <T bold>{c.name}</T>
                  <T small muted>{c.role} · {c.days}</T>
                </View>
              ))}
            </Card>

            {pack.hotels.length > 0 && (
              <>
                <Label>Hotels we&apos;ve booked</Label>
                <Card>{pack.hotels.map((h, i) => <T key={i}><T bold>{h.name}: </T>{h.note ?? "Details to follow"}</T>)}</Card>
              </>
            )}
            {pack.kit.length > 0 && (
              <>
                <Label>Kit to bring</Label>
                <Card>{pack.kit.map((x, i) => <T key={i}><T bold>{x.role}: </T>{x.kit}</T>)}</Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
