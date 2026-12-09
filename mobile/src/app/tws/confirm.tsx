import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { dept, q, spaceOf, type ConfirmList } from "@/lib/tws";

// Confirm days (stage 8): each week a freelancer took, how many days they worked, so they can invoice it.
// Workshop managers confirm anyone's; a build lead (a freelancer too) confirms their own department's.
// Weeks from the last six, once started, until invoiced. Needs a signal.

export default function Confirm() {
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<ConfirmList>("tws-confirm", `/api/staff-app/tws/confirm${q(slug)}`);
  const [edit, setEdit] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;

  const confirm = async (bookingId: number, monday: string, days: number) => {
    const k = `${bookingId}:${monday}`;
    setBusy(k); setError(null);
    try { s.set(await api<ConfirmList>("/api/staff-app/tws/confirm", { method: "PUT", json: { space: slug, bookingId, monday, days } })); const n = { ...edit }; delete n[k]; setEdit(n); }
    catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const weeks = [...new Set((d?.weeks ?? []).map((w) => w.monday))];
  return (
    <>
      <BackHeader title="Confirm days" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {error && <ErrorText>{error}</ErrorText>}
        {!d ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : !d.me.manager && !d.me.lead ? <Card><Empty>Build leads and workshop managers confirm days. You&apos;re not a lead on a live build.</Empty></Card>
          : d.weeks.length === 0 ? <Card><Empty>No weeks to confirm.</Empty></Card> : weeks.map((m) => {
            const list = d.weeks.filter((w) => w.monday === m);
            return (
              <View key={m} style={{ gap: 8 }}>
                <Label>{list[0].week}</Label>
                <Card>
                  {list.map((w, i) => {
                    const k = `${w.bookingId}:${w.monday}`;
                    const val = edit[k] ?? w.worked ?? w.booked;
                    return (
                      <View key={k} style={{ gap: 6 }}>
                        {i > 0 && <Divider />}
                        <Row icon="user" title={w.name} sub={`${dept(w.department)} · ${w.build} · ${w.booked} booked`}
                          right={w.confirmedBy ? <Chip tone="ok">{`${w.worked} confirmed`}</Chip> : <Chip tone="warn">To confirm</Chip>} />
                        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                          <View style={{ flex: 1 }}><Button kind="secondary" label="− ½ day" disabled={val <= 0} onPress={() => setEdit({ ...edit, [k]: Math.max(0, val - 0.5) })} /></View>
                          <T bold style={{ minWidth: 56, textAlign: "center" }}>{`${val} d`}</T>
                          <View style={{ flex: 1 }}><Button kind="secondary" label="+ ½ day" disabled={val >= 7} onPress={() => setEdit({ ...edit, [k]: Math.min(7, val + 0.5) })} /></View>
                        </View>
                        {(!w.confirmedBy || edit[k] != null) && <Button kind={w.confirmedBy ? "secondary" : "primary"} label={`Confirm ${val} day${val === 1 ? "" : "s"}`} busy={busy === k} onPress={() => confirm(w.bookingId, w.monday, val)} />}
                        {w.confirmedBy && edit[k] == null && <T small muted>{`Confirmed by ${w.confirmedBy}. Change it with − and +.`}</T>}
                      </View>
                    );
                  })}
                </Card>
              </View>
            );
          })}
      </Body>
    </>
  );
}
