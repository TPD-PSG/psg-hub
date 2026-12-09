import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { spaceOf, type TwsInvoice } from "@/lib/tws";
import { day, money2 } from "@/lib/crew";

// Freelancer invoices (stage 8): invoices made from confirmed days, checked against the booking's TWS PO.
// Workshop managers approve (Finance then pays) or send back with a note. Needs a signal.
type View_ = { canAct: boolean; invoices: TwsInvoice[] };

export default function Invoices() {
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<View_>("tws-invoices", slug ? `/api/spaces/${slug}/tws-invoices` : null);
  const [back, setBack] = useState<{ id: number; note: string } | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const waiting = (s.data?.invoices ?? []).filter((i) => i.approval === "waiting" && !i.paid);
  const rest = (s.data?.invoices ?? []).filter((i) => !waiting.includes(i)).slice(0, 20);

  const act = async (id: number, action: "approve" | "send_back", note?: string) => {
    setBusy(id); setError(null);
    try { s.set(await api<View_>(`/api/spaces/${slug}/tws-invoices`, { json: { id, action, note } })); setBack(null); } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const line = (i: TwsInvoice) => [i.job?.label, i.days ? `${i.days} days` : null, i.po ? `PO ${i.po.number}${i.po.total != null ? ` (${money2(i.po.invoiced ?? 0)} of ${money2(i.po.total)})` : ""}` : null, `sent ${day(i.sent)}`].filter(Boolean).join(" · ");
  return (
    <>
      <BackHeader title="Freelancer invoices" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {error && <ErrorText>{error}</ErrorText>}
        <Label>{`To approve (${waiting.length})`}</Label>
        {!s.data ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : waiting.length === 0 ? <Card><Empty>Nothing waiting.</Empty></Card> : waiting.map((i) => (
          <Card key={i.id}>
            <Row icon="file-text" title={`${i.freelancer} · ${i.reference ?? "Invoice"}`} sub={line(i)} right={<T bold>{money2(i.net + i.vat)}</T>} />
            {i.checks.map((c) => <Chip key={c} tone="danger">{c}</Chip>)}
            {s.data!.canAct && (back?.id === i.id ? (
              <>
                <Field label="Why it's going back" multiline value={back.note} onChangeText={(t) => setBack({ id: i.id, note: t })} />
                <Button kind="danger" label="Send it back" busy={busy === i.id} disabled={!back.note.trim()} onPress={() => act(i.id, "send_back", back.note)} />
                <Button kind="secondary" label="Cancel" onPress={() => setBack(null)} />
              </>
            ) : (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Button label="Approve" icon="check" busy={busy === i.id} disabled={!i.ok} onPress={() => act(i.id, "approve")} /></View>
                <View style={{ flex: 1 }}><Button kind="secondary" label="Send back" onPress={() => setBack({ id: i.id, note: "" })} /></View>
              </View>
            ))}
            {!s.data!.canAct && <T small muted>Workshop managers approve these.</T>}
          </Card>
        ))}
        {rest.length > 0 && (
          <>
            <Label>Recent</Label>
            <Card>
              {rest.map((i, k) => (
                <View key={i.id}>
                  {k > 0 && <Divider />}
                  <Row title={`${i.freelancer} · ${i.reference ?? "Invoice"}`} sub={line(i)} right={<Chip tone={i.paid ? "ok" : i.approval === "approved" ? "ok" : "plain"}>{i.paid ? "Paid" : i.approval === "approved" ? `Approved${i.approvedBy ? ` by ${i.approvedBy}` : ""}` : i.approval === "queried" ? "Sent back" : i.approval}</Chip>} />
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
