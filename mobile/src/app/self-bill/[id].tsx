import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day, money2 } from "@/lib/crew";

// One self-billed invoice (stage 3): who it's from and to, the lines, VAT and total, paid or when.
// "Save or share PDF" makes the PDF on the phone, to keep or send to an accountant.
type Doc = {
  reference: string; payDay: string | null; company: string | null;
  from: { name: string; email: string | null; vatNumber: string | null }; to: { name: string; address: string; vatNumber: string };
  lines: { description: string; quantity: number; unitPrice: number; vatRate: number }[]; net: number; vat: number; total: number; paid: boolean;
};
const esc = (v: string) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function html(d: Doc) {
  const rows = d.lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${money2(l.unitPrice)}</td><td class="n">${l.vatRate}%</td><td class="n">${money2(l.quantity * l.unitPrice)}</td></tr>`).join("");
  return `<html><head><meta charset="utf-8"><style>body{font-family:-apple-system,Helvetica,Arial;color:#0b1a3a;padding:32px;font-size:12px}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border-bottom:1px solid #d8dbe3;padding:6px 4px;text-align:left}.n{text-align:right}.cols{display:flex;gap:40px;margin-top:16px}.tot td{border:none;font-weight:700}</style></head><body>
<h1>Self-billed invoice ${esc(d.reference)}</h1><div>${d.payDay ? `Pay day ${day(d.payDay)}` : ""}${d.paid ? " · Paid" : ""}</div>
<div class="cols"><div><b>From (supplier)</b><br>${esc(d.from.name)}${d.from.email ? `<br>${esc(d.from.email)}` : ""}${d.from.vatNumber ? `<br>VAT ${esc(d.from.vatNumber)}` : "<br>Not VAT-registered"}</div>
<div><b>To (customer)</b><br>${esc(d.to.name)}<br>${esc(d.to.address).replace(/\n/g, "<br>")}<br>VAT ${esc(d.to.vatNumber)}</div></div>
<table><tr><th>Description</th><th class="n">Qty</th><th class="n">Price</th><th class="n">VAT</th><th class="n">Amount</th></tr>${rows}
<tr class="tot"><td colspan="4" class="n">Net</td><td class="n">${money2(d.net)}</td></tr><tr class="tot"><td colspan="4" class="n">VAT</td><td class="n">${money2(d.vat)}</td></tr><tr class="tot"><td colspan="4" class="n">Total</td><td class="n">${money2(d.total)}</td></tr></table>
<p style="margin-top:24px;color:#555">Made by the customer under the self-billing agreement between us. The supplier agrees not to issue their own invoice for these supplies.</p></body></html>`;
}

export default function SelfBill() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<Doc>(`crew-self-bill-${id}`, `/api/crew-app/self-bills/${id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;
  const pdf = async () => {
    if (!d) return;
    setBusy(true); setError(null);
    try {
      const { uri } = await Print.printToFileAsync({ html: html(d) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: d.reference });
      else setError("This phone can't share files.");
    } catch { setError("Couldn't make the PDF. Try again."); }
    setBusy(false);
  };
  if (!d) return (<><BackHeader title="Invoice" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>Loading…</Empty></Card></Body></>);
  return (
    <>
      <BackHeader title={d.reference} />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{money2(d.total)}</H2>
          <Chip tone={d.paid ? "ok" : "plain"}>{d.paid ? "Paid" : "To be paid"}{d.payDay ? ` ${day(d.payDay)}` : ""}</Chip>
          <T small muted>From {d.from.name} to {d.to.name}{d.company ? ` · ${d.company}` : ""}</T>
        </Card>
        <Card>
          {d.lines.map((l, i) => (
            <View key={i} style={{ gap: 2 }}>
              {i > 0 && <Divider />}
              <T>{l.description}</T>
              <T small muted>{l.quantity} × {money2(l.unitPrice)}{l.vatRate ? ` + ${l.vatRate}% VAT` : ""} = {money2(l.quantity * l.unitPrice)}</T>
            </View>
          ))}
          <Divider />
          <T>Net {money2(d.net)} · VAT {money2(d.vat)}</T>
          <T bold>Total {money2(d.total)}</T>
        </Card>
        <ErrorText>{error}</ErrorText>
        <Button icon="share" label="Save or share PDF" onPress={pdf} busy={busy} />
      </Body>
    </>
  );
}
