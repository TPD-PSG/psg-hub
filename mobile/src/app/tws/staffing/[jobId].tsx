import { useState } from "react";
import { Alert, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, Row, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { day, callNumber } from "@/lib/crew";
import type { Staffing, StaffingBooking } from "@/lib/tws";

// Staffing a build (stage 8): by department, days quoted against days given, each person's status and
// weeks, and Send offer to their phone (week by week). Adding people and rates stay on the website.
// Workshop staff. Needs a signal.
const WEEK: Record<string, string> = { offered: "waiting", accepted: "taken", declined: "declined" };

export default function StaffingScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const saved = useSaved<Staffing>(`tws-staffing-${jobId}`, `/api/jobs/${jobId}/staffing`);
  const v = saved.data;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const load = saved.refresh;
  const setV = saved.set;

  const offer = (b: StaffingBooking) => Alert.alert(`Send the offer to ${b.profile.name}?`, "They answer week by week on their phone. A TWS PO is raised for the weeks they take.", [
    { text: "Cancel", style: "cancel" },
    { text: "Send", onPress: async () => {
      setBusy(b.id); setError(null); setSent(null);
      try { setV(await api<Staffing>(`/api/build-staff/${b.id}/offer`, { json: {} })); setSent(`Offer sent to ${b.profile.name}.`); } catch (e) { setError(errorText(e)); }
      setBusy(null);
    } },
  ]);

  return (
    <>
      <BackHeader title="Staffing" />
      <Body onRefresh={load}>
        {(error ?? saved.error) && <ErrorText>{error ?? saved.error}</ErrorText>}
        {sent && <Card><T>{sent}</T></Card>}
        {!v ? <Card><Empty>{saved.error ? "Couldn't load the staffing." : "Loading…"}</Empty></Card> : (
          <>
            {v.completeBlock && <Card><T small muted>{v.completeBlock}</T></Card>}
            {v.summary.filter((d) => d.quoted || d.assigned || v.bookings.some((b) => b.department === d.department)).map((d) => {
              const people = v.bookings.filter((b) => b.department === d.department);
              return (
                <View key={d.department} style={{ gap: 8 }}>
                  <Label>{`${d.label} · ${d.assigned} of ${d.quoted} days given${d.over ? ` (${d.over} over)` : ""}`}</Label>
                  <Card>
                    {people.length === 0 ? <Empty>{`Nobody yet: ${d.remaining} days to give.`}</Empty> : people.map((b, i) => (
                      <View key={b.id} style={{ gap: 6 }}>
                        {i > 0 && <Divider />}
                        <Row icon="user" title={`${b.profile.name}${b.head ? " (lead)" : ""}`}
                          sub={[b.startDate ? `${day(b.startDate)}${b.endDate ? ` to ${day(b.endDate)}` : ""}` : "No dates", b.po ? `PO ${b.po}` : null].filter(Boolean).join(" · ")}
                          right={<Chip tone={b.status === "booked" ? "ok" : b.status === "pencil" ? "warn" : "plain"}>{b.status === "booked" ? "Booked" : b.status === "pencil" ? "Pencil" : "Asked"}</Chip>}
                          onPress={b.profile.phone ? () => callNumber(b.profile.phone!) : undefined} />
                        {b.weeks.length > 0 && <T small muted>{b.weeks.map((w) => `${day(w.monday)} ${WEEK[w.status] ?? w.status}`).join(" · ")}</T>}
                        {!b.offeredAt && <Button kind="secondary" icon="send" label="Send offer" busy={busy === b.id} onPress={() => offer(b)} />}
                      </View>
                    ))}
                  </Card>
                </View>
              );
            })}
            <T small muted>Add people, change dates and rates on the website.</T>
          </>
        )}
      </Body>
    </>
  );
}
