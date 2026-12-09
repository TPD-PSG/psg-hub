import { useState } from "react";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, Row, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { day, money2 } from "@/lib/crew";
import type { PayBooking } from "@/lib/tws";

// Pay (stage 8): each TWS booking's weeks (confirmed by your lead or the workshop manager), what's ready to
// invoice, and Make invoice against TWS's PO. Your own rates only. Needs a signal to invoice.
export default function Pay() {
  const s = useSaved<{ bookings: PayBooking[] }>("tws-pay", "/api/crew-app/tws-pay");
  const [making, setMaking] = useState<{ id: number; reference: string; vat: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const list = s.data?.bookings ?? [];

  const make = async () => {
    if (!making) return;
    setBusy(true); setError(null);
    try {
      const r = await api<{ bookings: PayBooking[] }>(`/api/crew-app/tws-pay/${making.id}`, { json: { reference: making.reference, vat: making.vat } });
      s.set(r); setMaking(null); setMade("Invoice sent to TWS. You'll be told when it's approved and paid.");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Pay and invoices" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {made && <Card><T>{made}</T></Card>}
        {error && <ErrorText>{error}</ErrorText>}
        {!s.data ? <Card><Empty>{s.error ?? "Loading…"}</Empty></Card> : list.length === 0 ? <Card><Empty>No TWS bookings with weeks you&apos;ve taken yet.</Empty></Card> : list.map((b) => (
          <Card key={b.id}>
            <H2>{b.job}</H2>
            <T small muted>{[b.basis === "week" ? "Week rate per full week" : "Day rate × days worked", b.po ? `PO ${b.po.number} (${money2(b.po.total)})` : "PO to follow"].join(" · ")}</T>
            <Divider />
            {b.weeks.map((w) => (
              <Row key={w.monday} title={w.label} sub={w.worked != null ? `${w.worked} of ${w.booked} days worked${w.confirmedBy ? `, confirmed by ${w.confirmedBy}` : ""}` : `${w.booked} days booked · waiting to be confirmed`}
                right={<Chip tone={w.state === "invoiced" ? "plain" : w.state === "confirmed" ? "ok" : "warn"}>{w.state === "invoiced" ? "Invoiced" : w.state === "confirmed" ? "Confirmed" : "Waiting"}</Chip>} />
            ))}
            {b.ready.weeks > 0 && (
              <>
                <Label>Ready to invoice</Label>
                {b.ready.lines.map((l, i) => <Row key={i} title={l.description} right={<T>{money2(l.quantity * l.unitCost)}</T>} />)}
                <Row title="Total before VAT" right={<T bold>{money2(b.ready.net)}</T>} />
                {b.ready.problem ? <T small danger>{b.ready.problem}</T> : making?.id === b.id ? (
                  <>
                    <Field label="Your invoice number" value={making.reference} onChangeText={(t) => setMaking({ ...making, reference: t })} />
                    <Toggle label="I charge VAT" value={making.vat} onChange={(v) => setMaking({ ...making, vat: v })} />
                    <Button label="Send the invoice" icon="send" busy={busy} disabled={!making.reference.trim()} onPress={make} />
                    <Button kind="secondary" label="Cancel" onPress={() => setMaking(null)} />
                  </>
                ) : <Button label="Make invoice" icon="file-text" onPress={() => { setMade(null); setMaking({ id: b.id, reference: "", vat: false }); }} />}
              </>
            )}
            {b.invoices.length > 0 && (
              <>
                <Label>Invoices</Label>
                {b.invoices.map((i) => <Row key={i.id} title={i.reference ?? "Invoice"} sub={`${money2(i.net + i.vat)} · sent ${day(i.sent)}`} right={<Chip tone={i.state === "paid" ? "ok" : i.state === "sent back" ? "danger" : "plain"}>{i.state}</Chip>} />)}
              </>
            )}
          </Card>
        ))}
      </Body>
    </>
  );
}
