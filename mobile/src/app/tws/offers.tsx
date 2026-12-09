import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { money, callNumber } from "@/lib/crew";
import type { WorkshopOffer } from "@/lib/tws";

// Workshop offers (stage 8): a build offered to you, answered week by week. Your own rate shows; TWS's PO
// follows the weeks you take. Freelancers with a crew record. Needs a signal to answer.
type Ans = "accept" | "decline";

export default function Offers() {
  const s = useSaved<{ jobs: WorkshopOffer[] }>("tws-offers", "/api/crew-app/workshop");
  const [picks, setPicks] = useState<Record<string, Ans>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jobs = s.data?.jobs ?? [];

  const send = async (o: WorkshopOffer) => {
    const weeks: Record<string, Ans> = {};
    for (const w of o.weeks) if (w.status === "offered" && picks[`${o.id}:${w.monday}`]) weeks[w.monday] = picks[`${o.id}:${w.monday}`];
    if (!Object.keys(weeks).length) return setError("Accept or decline at least one week");
    setBusy(o.id); setError(null);
    try { await api(`/api/crew-app/workshop/${o.id}`, { json: { weeks } }); await s.refresh(); } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Workshop offers" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {error && <ErrorText>{error}</ErrorText>}
        {!s.data ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : jobs.length === 0 ? <Card><Empty>No workshop offers or bookings right now.</Empty></Card> : jobs.map((o) => {
          const open = o.weeks.filter((w) => w.status === "offered");
          return (
            <Card key={o.id}>
              <H2>{o.job.title}</H2>
              <T muted>{[o.job.number, o.job.show, `${o.role}${o.youLead ? " lead" : ""}`].filter(Boolean).join(" · ")}</T>
              <T small muted>{`${o.job.workshop} · ${o.day.start}–${o.day.end}${o.pay.dayRate ? ` · ${money(o.pay.dayRate)} a day` : ""}${o.pay.weekRate ? ` · ${money(o.pay.weekRate)} a week` : ""}`}</T>
              {o.notes && <T small>{o.notes}</T>}
              <Divider />
              {o.weeks.map((w) => {
                const k = `${o.id}:${w.monday}`;
                return (
                  <View key={w.monday} style={{ gap: 6, paddingVertical: 4 }}>
                    <Row title={w.label} sub={`${w.days} day${w.days === 1 ? "" : "s"}`} right={w.status !== "offered" ? <Chip tone={w.status === "accepted" ? "ok" : "plain"}>{w.status === "accepted" ? "Taken" : "Declined"}</Chip> : undefined} />
                    {w.status === "offered" && (
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <View style={{ flex: 1 }}><Button kind={picks[k] === "accept" ? "primary" : "secondary"} label="Accept" onPress={() => setPicks({ ...picks, [k]: "accept" })} /></View>
                        <View style={{ flex: 1 }}><Button kind={picks[k] === "decline" ? "danger" : "secondary"} label="Decline" onPress={() => setPicks({ ...picks, [k]: "decline" })} /></View>
                      </View>
                    )}
                  </View>
                );
              })}
              {open.length > 0 && <Button label="Send my answers" icon="send" busy={busy === o.id} onPress={() => send(o)} />}
              {o.reportTo && (<><Label>Report to</Label><Row icon="user" title={o.reportTo.name} sub={o.reportTo.role} onPress={o.reportTo.phone ? () => callNumber(o.reportTo!.phone!) : undefined} /></>)}
            </Card>
          );
        })}
      </Body>
    </>
  );
}
