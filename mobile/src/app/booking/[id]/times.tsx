import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, SavedLine, T, TimeField } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso } from "@/lib/format";
import { tw, type W } from "@/lib/staff";

// Worked times on a crew booking (stage 5): each person's days so far. Confirm what they agreed (one day,
// or every agreed day at once); a queried day shows what they say they worked and why: confirm their
// times, the booked times, or put what you settle on. A person with every day confirmed goes to
// "Times confirmed" for pay. With no signal it's kept and sent later.
type Day = { dayId: string; date: string; label: string; booked: W | null; worked: W | null; hours: number | null; state: string; note: string | null; changed: boolean; clock: { inTime: string | null; outTime: string | null } | null };
type Person = { pickId: number; name: string; role: string; status: string; days: Day[]; waiting: number; toCheck: number; allConfirmed: boolean };
type Data = { people: Person[]; waiting: number; toCheck: number };
const STATE: Record<string, [string, "plain" | "warn" | "ok" | "danger"]> = {
  agreed: ["Agreed by them", "plain"], queried: ["Queried", "warn"], confirmed: ["Confirmed", "ok"], to_check: ["Not sent by them yet", "plain"], coming: ["Coming", "plain"],
};

export default function BookingTimes() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const path = `/api/crew/plans/${id}/times`;
  const s = useSaved<Data>(`staff-times-${id}`, path);
  const [edit, setEdit] = useState<{ key: string; call: string; end: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const k = (p: Person, d: Day) => `${p.pickId}:${d.date}`;

  const confirm = async (key: string, json: Record<string, unknown>, label: string, mark: (x: Data) => Data) => {
    setBusy(key); setError(null); setDone(null);
    try { s.set(await api<Data>(path, { json })); setEdit(null); }
    catch (e) {
      if (isOffline(e)) { await enqueue({ label, method: "POST", path, json }); if (s.data) s.set(mark(s.data)); setEdit(null); setDone("No signal: kept on the phone and sent when you're back online."); }
      else setError(errorText(e));
    }
    setBusy(null);
  };
  const markDay = (pickId: number, date: string) => (x: Data): Data => ({ ...x, people: x.people.map((p) => (p.pickId !== pickId ? p : { ...p, days: p.days.map((d) => (d.date === date ? { ...d, state: "confirmed" } : d)) })) });
  const markAll = (x: Data): Data => ({ ...x, people: x.people.map((p) => ({ ...p, days: p.days.map((d) => (d.state === "agreed" ? { ...d, state: "confirmed" } : d)) })) });

  const d = s.data;
  const agreed = d ? d.people.reduce((a, p) => a + p.days.filter((x) => x.state === "agreed").length, 0) : 0;
  return (
    <>
      <BackHeader title="Worked times" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <ErrorText>{error}</ErrorText>
        {done && <Card><T>{done}</T></Card>}
        {agreed > 0 && (
          <Card>
            <T>{agreed} day{agreed === 1 ? "" : "s"} agreed by the crew and waiting for you.</T>
            <Button label={`Confirm all ${agreed} agreed`} icon="check-circle" onPress={() => confirm("all", { all: true }, "Confirm all agreed times", markAll)} busy={busy === "all"} />
          </Card>
        )}
        {!d ? <Card><Empty>Loading…</Empty></Card> : d.people.length === 0 ? <Card><Empty>Nobody&apos;s worked on this booking yet.</Empty></Card> : d.people.map((p) => (
          <View key={p.pickId} style={{ gap: 8 }}>
            <Label>{p.name} · {p.role}</Label>
            <Card>
              {p.days.length === 0 ? <Empty>No days worked yet.</Empty> : p.days.map((x, i) => {
                const key = k(p, x);
                const st = STATE[x.state] ?? [x.state, "plain"];
                return (
                  <View key={key} style={{ gap: 6 }}>
                    {i > 0 && <Divider />}
                    <H2>{dayLabel(fromIso(x.date))}</H2>
                    <T small muted>{[x.booked ? `Booked ${tw(x.booked)}` : "No booked times", x.clock?.inTime ? `Clocked ${x.clock.inTime}–${x.clock.outTime ?? "…"}` : null].filter(Boolean).join(" · ")}</T>
                    {x.worked && <T>{x.state === "confirmed" ? "Confirmed" : "They say"} {tw(x.worked)}{x.hours != null ? ` · ${Math.round(x.hours * 100) / 100} hrs` : ""}</T>}
                    {x.note && <T small>“{x.note}”</T>}
                    <Chip tone={st[1]}>{st[0]}</Chip>
                    {x.clock?.inTime && !x.clock.outTime && x.state !== "confirmed" ? <T small muted>Still clocked in: confirm once they&apos;ve finished.</T> : x.state !== "confirmed" && x.state !== "coming" && (edit?.key === key ? (
                      <View style={{ gap: 8 }}>
                        <View style={{ flexDirection: "row", gap: 8 }}><TimeField label="Started" value={edit.call} onChange={(v) => setEdit({ ...edit, call: v })} /><TimeField label="Finished" value={edit.end} onChange={(v) => setEdit({ ...edit, end: v })} /></View>
                        <Button label="Confirm these times" onPress={() => confirm(key, { pickId: p.pickId, date: x.date, call: edit.call, end: edit.end }, `Confirm ${p.name}'s times`, markDay(p.pickId, x.date))} disabled={!edit.call || !edit.end} busy={busy === key} />
                        <Button kind="secondary" label="Back" onPress={() => setEdit(null)} />
                      </View>
                    ) : (
                      <View style={{ gap: 8 }}>
                        {(x.worked || x.booked) && <Button label={x.state === "queried" ? "Confirm their times" : x.worked ? "Confirm" : "Confirm the booked times"} icon="check" busy={busy === key}
                          onPress={() => confirm(key, { pickId: p.pickId, date: x.date }, `Confirm ${p.name}'s times`, markDay(p.pickId, x.date))} />}
                        {x.state === "queried" && x.booked && <Button kind="secondary" label="Use the booked times" busy={busy === `${key}b`}
                          onPress={() => confirm(`${key}b`, { pickId: p.pickId, date: x.date, call: x.booked!.call, end: x.booked!.end, splitCall: x.booked!.split?.call ?? null, splitEnd: x.booked!.split?.end ?? null }, `Confirm ${p.name}'s booked times`, markDay(p.pickId, x.date))} />}
                        <Button kind="secondary" label="Put other times" onPress={() => setEdit({ key, call: x.worked?.call ?? x.booked?.call ?? "", end: x.worked?.end ?? x.booked?.end ?? "" })} />
                      </View>
                    ))}
                  </View>
                );
              })}
            </Card>
          </View>
        ))}
      </Body>
    </>
  );
}
