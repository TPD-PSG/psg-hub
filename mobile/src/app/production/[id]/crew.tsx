import { useState } from "react";
import { Linking, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayRange } from "@/lib/format";
import { PLAN_LABEL } from "@/lib/staff";
import { showKey, type ShowCrew } from "@/lib/pmShows";

// Who's on a show (stage 6): freelancers asking to see it in the app (give access or not this time), the
// show's crew bookings (open one to fill places and send), and the crew list with a Call button.
export default function Crew() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowCrew>(showKey(id, "crew"), `/api/staff-app/shows/${id}/crew`);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;

  const decide = async (crewId: number, status: "given" | "denied") => {
    setBusy(`${crewId}:${status}`); setError(null);
    try {
      await api(`/api/productions/${id}/crew-app`, { json: { crewId, status } });
      await s.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="Crew" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            {d.app.asked.length > 0 && (
              <>
                <Label>Asking to see this show in the app</Label>
                <Card>
                  {d.app.asked.map((c, i) => (
                    <View key={c.id} style={{ gap: 6 }}>
                      {i > 0 && <Divider />}
                      <T bold>{c.name}</T>
                      <T small muted>{c.discipline} · accepted a place on the crew</T>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <View style={{ flex: 1 }}><Button icon="check" label="Give access" onPress={() => decide(c.id, "given")} busy={busy === `${c.id}:given`} disabled={!!busy} /></View>
                        <View style={{ flex: 1 }}><Button kind="secondary" label="Not this time" onPress={() => decide(c.id, "denied")} busy={busy === `${c.id}:denied`} disabled={!!busy} /></View>
                      </View>
                    </View>
                  ))}
                  <ErrorText>{error}</ErrorText>
                  <T small muted>With access they see the venue, toolbox talk, documents to sign and shared tasks{d.app.endsOn ? `, until ${dayRange(d.app.endsOn, d.app.endsOn)}` : ""}.</T>
                </Card>
              </>
            )}

            <Label>Crew bookings</Label>
            <Card>
              {d.bookings.length === 0 ? <T muted>No crew bookings on this show.</T> : d.bookings.map((b) => (
                <Row key={b.id} icon="briefcase" title={b.name}
                  sub={[b.first && b.last ? dayRange(b.first, b.last) : "No dates yet", PLAN_LABEL[b.status] ?? b.status, `${b.booked} booked`].join(" · ")}
                  right={b.open ? <Chip tone="warn">{`${b.open} to fill`}</Chip> : null}
                  onPress={() => router.push(`/booking/${b.id}`)} />
              ))}
            </Card>

            <Label>{`Crew list (${d.people.length})`}</Label>
            <Card>
              {d.people.length === 0 ? <T muted>Nobody on the show&apos;s crew list yet.</T> : d.people.map((p, i) => (
                <View key={p.id} style={{ gap: 4 }}>
                  {i > 0 && <Divider />}
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1, gap: 1 }}>
                      <T bold>{p.name}</T>
                      <T small muted>{[p.role ?? p.discipline, p.start && p.end ? dayRange(p.start, p.end) : null, p.via].filter(Boolean).join(" · ")}</T>
                    </View>
                    {p.phone && <Button kind="secondary" icon="phone" label="Call" onPress={() => Linking.openURL(`tel:${p.phone!.replace(/[^\d+]/g, "")}`)} />}
                  </View>
                </View>
              ))}
            </Card>
            {d.app.given.length > 0 && <T small muted>Can see it in the app: {d.app.given.map((c) => c.name).join(", ")}</T>}
          </>
        )}
      </Body>
    </>
  );
}
