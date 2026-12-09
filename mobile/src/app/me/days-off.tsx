import { useState } from "react";
import { Alert, View } from "react-native";
import { BackHeader, Body, Button, Card, DateField, Divider, Empty, ErrorText, Field, Row, SavedLine, T } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { dayRange, isoDay } from "@/lib/format";
import type { DayOff, DaysOff } from "@/lib/meTypes";

// Days you can't work: works with no signal (saved, sent later). The office sees them when picking crew.
export default function DaysOffScreen() {
  const s = useSaved<DaysOff>("me-days-off", "/api/crew-app/me/days-off");
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ startDate: "", endDate: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const save = async () => {
    const body = { startDate: f.startDate, endDate: f.endDate || f.startDate, reason: f.reason.trim() || null };
    setBusy(true); setError(null); setNote(null);
    try {
      const r = await api<DaysOff & { clashes?: { job: string; days: string[] }[] }>("/api/crew-app/me/days-off", { json: body });
      s.set({ daysOff: r.daysOff });
      if (r.clashes?.length) setNote(`You're booked or pencilled on some of those days (${r.clashes.map((c) => c.job).join(", ")}). The PM has been told.`);
      setAdding(false); setF({ startDate: "", endDate: "", reason: "" });
    } catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Days off: ${dayRange(body.startDate, body.endDate)}`, method: "POST", path: "/api/crew-app/me/days-off", json: body });
        setNote("No signal: saved on this phone. It goes to the Hub when you're back online.");
        setAdding(false); setF({ startDate: "", endDate: "", reason: "" });
      } else setError(errorText(e));
    }
    setBusy(false);
  };
  const remove = (d: DayOff) => Alert.alert(`Take off ${dayRange(d.startDate, d.endDate)}?`, "The office will see you as free again.", [
    { text: "Keep", style: "cancel" },
    { text: "Take off", style: "destructive", onPress: async () => {
      try { s.set(await api<DaysOff>(`/api/crew-app/me/days-off?id=${d.id}`, { method: "DELETE" })); } catch (e) { Alert.alert("Not taken off", errorText(e)); }
    } },
  ]);

  return (
    <>
      <BackHeader title="Days you can't work" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {note && <Card><T>{note}</T></Card>}
        <Card>
          {!s.data ? <Empty>Loading…</Empty> : s.data.daysOff.length === 0 ? <Empty>None added. Add holidays and other days you can&apos;t work, so the office doesn&apos;t offer you them.</Empty> : s.data.daysOff.map((d, i) => (
            <View key={d.id}>
              {i > 0 && <Divider />}
              <Row title={dayRange(d.startDate, d.endDate)} sub={d.canRemove ? d.reason : `${d.reason ? `${d.reason} · ` : ""}added by the office`} onPress={d.canRemove ? () => remove(d) : undefined} />
            </View>
          ))}
        </Card>
        {!adding && <Button label="Add days" icon="plus" onPress={() => setAdding(true)} />}
        {adding && (
          <Card>
            <DateField label="From" value={f.startDate} onChange={(v) => setF({ ...f, startDate: v, endDate: f.endDate && f.endDate < v ? v : f.endDate })} minimum={new Date()} />
            <DateField label="To (leave empty for one day)" value={f.endDate} onChange={(v) => setF({ ...f, endDate: v })} minimum={f.startDate ? new Date(f.startDate) : new Date()} />
            <Field label="Why (optional, the office sees this)" value={f.reason} onChangeText={(v) => setF({ ...f, reason: v })} placeholder="e.g. Holiday" />
            <ErrorText>{error}</ErrorText>
            <Button label="Save" onPress={save} busy={busy} disabled={!f.startDate || f.startDate < isoDay(new Date())} />
            <Button kind="secondary" label="Cancel" onPress={() => { setAdding(false); setError(null); }} />
          </Card>
        )}
        <T small muted>If you&apos;re already booked on any of them, the PM is told.</T>
      </Body>
    </>
  );
}
