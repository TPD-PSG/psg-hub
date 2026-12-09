import { useState } from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { TabHeader, Body, Button, Card, Chip, Divider, Empty, Field, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { answerBooking, span, day, type Ask, type Shift, type ShiftList } from "@/lib/crew";
import type { ShowItem } from "@/lib/show";

// Shifts (stage 3): anything waiting for an answer at the top with Accept (or "I can hold the dates")
// and "I can't do it"; then the rest; then older-style hire crew jobs. Saved for no signal.
const OFFER_WORDS: Record<string, string> = { booked: "Booked", offered: "Waiting for your answer", available: "You said you can do it", unavailable: "You said you can't", released: "Not needed" };
const tone = (s: Shift) => (s.cancelled ? "danger" : s.status === "pencil" ? "warn" : s.status === "confirmed" || s.status === "times_confirmed" ? "ok" : "plain") as "danger" | "warn" | "ok" | "plain";

export default function Shifts() {
  const s = useSaved<ShiftList>("crew-shifts", "/api/crew-app/shifts");
  const asks = useSaved<{ asks: Ask[] }>("crew-asks", "/api/crew-app/availability");
  const shows = useSaved<{ shows: ShowItem[] }>("crew-shows", "/api/crew-app/shows");
  const [saying, setSaying] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const answer = async (x: Shift, a: "accepted" | "declined") => {
    setBusy(x.id); setMsg(null);
    try {
      const r = await answerBooking(x.token, a, note, `${a === "accepted" ? "Accept" : "Can't do"}: ${x.role}, ${x.job}`);
      if (r === "saved") {
        setMsg("No signal: your answer is saved on this phone and goes when you're back online.");
        if (s.data) s.set({ ...s.data, shifts: s.data.shifts.map((y) => (y.id === x.id ? { ...y, canAnswer: false, message: "Answer waiting to send" } : y)) });
      } else await s.refresh();
      setSaying(null); setNote("");
    } catch (e) { Alert.alert("Not sent", errorText(e)); }
    setBusy(null);
  };

  const card = (x: Shift) => (
    <Card key={x.id} style={x.cancelled ? { opacity: 0.7 } : undefined}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flex: 1 }}><H2>{x.role}</H2><T muted>{x.job}</T></View>
        <Chip tone={tone(x)}>{x.cancelled ? "Cancelled" : x.statusLabel}</Chip>
      </View>
      <T bold>{span(x.first, x.last)}{x.where ? <T muted> · {x.where}</T> : null}</T>
      {x.days.slice(0, 4).map((d) => <T key={d} small muted>• {d}</T>)}
      {x.days.length > 4 && <T small muted>and {x.days.length - 4} more</T>}
      <T small muted>{x.message}</T>
      {x.canAnswer && saying !== x.id && (
        <View style={{ gap: 8 }}>
          <Button label={x.status === "pencil" ? "I can hold the dates" : "Accept"} icon="check" onPress={() => answer(x, "accepted")} busy={busy === x.id} />
          <Button kind="secondary" label="I can't do it" onPress={() => { setSaying(x.id); setNote(""); }} />
        </View>
      )}
      {saying === x.id && (
        <View style={{ gap: 8 }}>
          <Field label="Anything to tell us? (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
          <Button kind="danger" label="Tell them I can't" onPress={() => answer(x, "declined")} busy={busy === x.id} />
          <Button kind="secondary" label="Back" onPress={() => setSaying(null)} />
        </View>
      )}
      <Divider />
      <Row title="Where, who to report to, clock in" onPress={() => router.push(`/shift/${x.id}`)} />
    </Card>
  );

  const d = s.data;
  const waiting = d?.shifts.filter((x) => x.canAnswer) ?? [];
  const rest = d?.shifts.filter((x) => !x.canAnswer) ?? [];
  const openAsks = asks.data?.asks.filter((a) => !a.answered) ?? [];
  return (
    <>
      <TabHeader title="Shifts" />
      <Body refreshing={s.loading && !!d} onRefresh={() => { s.refresh(); asks.refresh(); shows.refresh(); }}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {msg && <Card><T>{msg}</T></Card>}
        {(asks.data?.asks.length ?? 0) > 0 && (
          <Card>
            <Row icon="help-circle" title={openAsks.length ? `Are you free? ${openAsks.length} to answer` : "Are you free?"} sub={openAsks.length ? "Tick the days you can do" : "You've answered them all. Change an answer here."} onPress={() => router.push("/free")} />
          </Card>
        )}
        {(shows.data?.shows.length ?? 0) > 0 && (
          <Card>
            {shows.data!.shows.map((x) => (
              <Row key={x.id} icon="film" title={x.name} sub={`Show info${x.toDo ? ` · ${x.toDo} to do` : ""}`} onPress={() => router.push(`/show/${x.id}`)} />
            ))}
          </Card>
        )}
        {!d ? <Card><Empty>Loading your shifts…</Empty></Card> : (
          <>
            {waiting.length > 0 && <Label>Waiting for your answer</Label>}
            {waiting.map(card)}
            <Label>Your shifts</Label>
            {rest.length === 0 ? <Card><Empty>{waiting.length ? "Nothing else booked yet." : "Nothing booked yet. When we offer you work it shows here, and you get a notification."}</Empty></Card> : rest.map(card)}
            {d.offers.length > 0 && (
              <>
                <Label>Hire and show crew jobs</Label>
                <Card>
                  {d.offers.map((o, i) => (
                    <View key={o.link}>
                      {i > 0 && <Divider />}
                      <Row title={`${o.role}${o.for ? ` · ${o.for}` : ""}`} sub={`${day(o.date)}${o.callTime ? `, call ${o.callTime}` : ""} · ${OFFER_WORDS[o.status] ?? o.status}`} onPress={() => router.push(`/offer/${o.link.split("/").pop()}`)} />
                    </View>
                  ))}
                </Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
