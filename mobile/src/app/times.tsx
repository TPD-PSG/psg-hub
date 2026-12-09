import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, T, TimeField } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { day } from "@/lib/crew";

// Check your times (stage 3): each day you've worked, "Times are right" or put what you worked (the PM
// is told). Works with no signal (sent later). Then the days you've already sent, and where they are.
type W = { call: string; end: string; split: { call: string; end: string } | null };
type Day = { pickId: number; job: string; role: string; date: string; label: string; booked: W | null; worked: W | null; hours: number | null; state: string; note: string | null; changed: boolean };
type Data = { toCheck: Day[]; sent: Day[] };
const tw = (w: W) => `${w.call}–${w.end}${w.split ? `, then ${w.split.call}–${w.split.end}` : ""}`;
const STATE: Record<string, [string, "plain" | "warn" | "ok"]> = { agreed: ["Sent: waiting for the PM", "plain"], queried: ["Queried: waiting for the PM", "warn"], confirmed: ["Confirmed for pay", "ok"] };

export default function Times() {
  const s = useSaved<Data>("crew-times", "/api/crew-app/times");
  const [q, setQ] = useState<{ key: string; call: string; end: string; splitCall: string; splitEnd: string; note: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = (x: Day) => `${x.pickId}:${x.date}`;

  const send = async (x: Day, body: Record<string, unknown>) => {
    const json = { pickId: x.pickId, date: x.date, ...body };
    setBusy(key(x)); setError(null);
    try { s.set(await api<Data>("/api/crew-app/times", { json })); setQ(null); }
    catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Times for ${day(x.date)}: ${x.job}`, method: "POST", path: "/api/crew-app/times", json });
        if (s.data) s.set({ ...s.data, toCheck: s.data.toCheck.filter((y) => key(y) !== key(x)) });
        setQ(null);
      } else setError(errorText(e));
    }
    setBusy(null);
  };

  const d = s.data;
  return (
    <>
      <BackHeader title="Check your times" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <ErrorText>{error}</ErrorText>
        {!d ? <Card><Empty>Loading…</Empty></Card> : d.toCheck.length === 0 ? <Card><Empty>Nothing to check. After each day you work, it shows here to say the times are right.</Empty></Card> : d.toCheck.map((x) => (
          <Card key={key(x)}>
            <H2>{x.job}</H2>
            <T muted>{day(x.date)}{x.label ? ` (${x.label})` : ""} · {x.role}</T>
            <T>{x.booked ? `Booked ${tw(x.booked)}${x.hours != null ? ` · ${Math.round(x.hours * 100) / 100} hrs` : ""}` : "No booked times: put what you worked"}</T>
            {q?.key === key(x) ? (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", gap: 8 }}><TimeField label="Started" value={q.call} onChange={(v) => setQ({ ...q, call: v })} /><TimeField label="Finished" value={q.end} onChange={(v) => setQ({ ...q, end: v })} /></View>
                <View style={{ flexDirection: "row", gap: 8 }}><TimeField label="Back on (split)" value={q.splitCall} onChange={(v) => setQ({ ...q, splitCall: v })} /><TimeField label="Finished" value={q.splitEnd} onChange={(v) => setQ({ ...q, splitEnd: v })} /></View>
                <Field label="What was different?" value={q.note} onChangeText={(v) => setQ({ ...q, note: v })} maxLength={300} placeholder="e.g. get-out ran over" />
                <Button label="Send to the PM" onPress={() => send(x, { call: q.call, end: q.end, splitCall: q.splitCall || null, splitEnd: q.splitEnd || null, note: q.note })} busy={busy === key(x)} />
                <Button kind="secondary" label="Back" onPress={() => setQ(null)} />
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {x.booked && <Button label="Times are right" icon="check" onPress={() => send(x, { ok: true })} busy={busy === key(x)} />}
                <Button kind="secondary" label={x.booked ? "Query" : "Put my times"} onPress={() => setQ({ key: key(x), call: x.booked?.call ?? "", end: x.booked?.end ?? "", splitCall: x.booked?.split?.call ?? "", splitEnd: x.booked?.split?.end ?? "", note: "" })} />
              </View>
            )}
          </Card>
        ))}
        {(d?.sent.length ?? 0) > 0 && (
          <>
            <Label>Times sent</Label>
            <Card>
              {d!.sent.slice(0, 20).map((x, i) => (
                <View key={key(x)} style={{ gap: 4 }}>
                  {i > 0 && <Divider />}
                  <T bold>{x.job}</T>
                  <T small muted>{day(x.date)}{x.worked ? ` · ${tw(x.worked)}` : ""}</T>
                  <Chip tone={STATE[x.state]?.[1] ?? "plain"}>{STATE[x.state]?.[0] ?? x.state}</Chip>
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
