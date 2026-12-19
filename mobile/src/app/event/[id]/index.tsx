import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, H2, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { callNumber, day, todayIso } from "@/lib/crew";
import { ISSUE_LABEL, eventKey, nowAndNext, type EventView } from "@/lib/events";
import { theme } from "@/lib/theme";

const nowHm = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London" });
const stamp = (s: string) => new Date(s).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

// Events stage 3.2 (mock-up "Phone run sheet"): an event's run sheets as sent from the Hub, today first with
// what's on now and next, radio channels, site contacts to call and their own shift. Saved for no signal.
export default function EventRunSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<EventView>(eventKey(id), `/api/crew-app/events/${id}`);
  const [pick, setPick] = useState<string | null>(null);
  const [hm, setHm] = useState(nowHm);
  useEffect(() => { const t = setInterval(() => setHm(nowHm()), 30000); return () => clearInterval(t); }, []);
  const x = s.data;
  if (!x) return (<><BackHeader title="Run sheet" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.error ?? "Loading…"}</Empty></Card></Body></>);

  const today = todayIso();
  const sel = x.days.find((d) => d.day === pick) ?? x.days.find((d) => d.day >= today) ?? x.days[x.days.length - 1] ?? null;
  const live = sel?.day === today ? nowAndNext(sel.rows, hm) : { now: null, next: null };
  return (
    <>
      <BackHeader title={x.name} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{x.name}</H2>
          {x.where ? <T muted>{x.where}</T> : null}
        </Card>

        {x.days.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {x.days.map((d) => {
              const on = d.day === sel?.day;
              return (
                <Pressable key={d.day} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setPick(d.day)}
                  style={{ minHeight: 40, paddingHorizontal: 14, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primary : theme.panel }}>
                  <T bold style={{ color: on ? theme.onPrimary : theme.text }}>{day(d.day)}</T>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {sel ? (
          <>
            <Label>{`Run sheet · ${sel.phase}`}</Label>
            <Card>
              <T bold>{sel.label}</T>
              <T small muted>Sent {stamp(sel.sentAt)}</T>
              {sel.rows.map((r, i) => {
                const now = live.now === r, next = live.next === r;
                return (
                  <View key={i}>
                    <Divider />
                    <View style={{ flexDirection: "row", gap: 12, paddingVertical: 4, backgroundColor: now ? theme.okBg : next ? theme.chipBg : undefined, borderRadius: 6 }}>
                      <T bold style={{ width: 52, fontSize: 16 }}>{r.time}</T>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <T bold>{r.what}</T>{now ? <Chip tone="ok">Now</Chip> : next ? <Chip>Next</Chip> : null}
                        </View>
                        {r.where || r.who ? <T small muted>{[r.where, r.who].filter(Boolean).join(" · ")}</T> : null}
                        {r.notes ? <T small>{r.notes}</T> : null}
                      </View>
                    </View>
                  </View>
                );
              })}
              {sel.notes ? (<><Divider /><T small>{sel.notes}</T></>) : null}
            </Card>
          </>
        ) : <Card><Empty>No run sheet sent yet.</Empty></Card>}

        <Button kind="danger" icon="alert-triangle" label="Report an issue" onPress={() => router.push({ pathname: "/event/[id]/issue", params: { id: String(x.id), name: x.name } })} />
        {(x.myIssues?.length ?? 0) > 0 && (
          <>
            <Label>Issues you reported</Label>
            <Card>
              {x.myIssues!.slice(0, 8).map((i, n) => (
                <View key={i.id} style={{ gap: 2 }}>
                  {n > 0 && <Divider />}
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <T bold style={{ flex: 1 }}>{`${i.time} ${i.text}`}</T>
                    <Chip tone={i.status === "done" ? "ok" : i.status === "action" ? "warn" : "danger"}>{ISSUE_LABEL[i.status]}</Chip>
                  </View>
                  {i.action ? <T small muted>{i.action}</T> : null}
                </View>
              ))}
            </Card>
          </>
        )}

        {x.channels.length > 0 && (
          <>
            <Label>Radio</Label>
            <Card>{x.channels.map((c) => <T key={c.ch}><T bold>{`Ch ${c.ch}`}</T> {c.label}</T>)}</Card>
          </>
        )}

        {x.siteContacts.length > 0 && (
          <>
            <Label>Site contacts</Label>
            <Card>
              {x.siteContacts.map((c, i) => (
                <View key={i} style={{ gap: 4 }}>
                  {i > 0 && <Divider />}
                  <T bold>{c.role || c.company || c.name}</T>
                  <T small muted>{[c.role || c.company ? c.name : null, c.radio ? `Ch ${c.radio}` : null].filter(Boolean).join(" · ")}</T>
                  {c.phone ? <Button kind="secondary" icon="phone" label={`Call ${c.phone}`} onPress={() => callNumber(c.phone!)} /> : null}
                </View>
              ))}
            </Card>
          </>
        )}

        {x.shifts.length > 0 && (
          <>
            <Label>Your shift</Label>
            <Card>
              {x.shifts.map((sh) => (
                <View key={sh.id} style={{ gap: 4 }}>
                  <T bold>{sh.role}{sh.cancelled ? " (cancelled)" : ""}</T>
                  {sh.days.slice(0, 6).map((d) => <T key={d} small muted>{d}</T>)}
                  <Button kind="secondary" icon="arrow-right" label="Calls and clock in" onPress={() => router.push(`/shift/${sh.id}`)} />
                </View>
              ))}
            </Card>
          </>
        )}
        <T small muted>{`Saved on this phone, so it opens with no signal.${x.endsOn ? ` Here until ${day(x.endsOn)}.` : ""}`}</T>
      </Body>
    </>
  );
}
