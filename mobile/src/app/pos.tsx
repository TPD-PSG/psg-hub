import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, H2, SavedLine, T } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { pickPhoto, type Photo } from "@/lib/photo";
import { money, todayIso } from "@/lib/crew";
import { isoDay } from "@/lib/format";
import { formWith } from "@/lib/photo";

// Freelancers' purchase orders (stage 3): what each covers, what's been invoiced, and send your invoice
// against one (a PDF or a photo). With no signal the invoice is saved and sent later.
type Inv = { id: number; reference: string | null; net: number; vat: number; sent: string; state: string };
type Po = { id: number; number: string; job: string; company: string | null; cancelled: boolean; total: number; invoiced: number; left: number; lines: { description: string; quantity: number; unitCost: number }[]; invoices: Inv[] };
const STATE: Record<string, [string, "plain" | "ok" | "warn"]> = { sent: ["Sent", "plain"], approved: ["Approved", "ok"], queried: ["Queried: the office will be in touch", "warn"], paid: ["Paid", "ok"] };

export default function Pos() {
  const s = useSaved<{ pos: Po[] }>("crew-pos", "/api/crew-app/pos");
  const [open, setOpen] = useState<number | null>(null);
  const [f, setF] = useState({ reference: "", issueDate: todayIso(), net: "", vat: "" });
  const [file, setFile] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const send = async (po: Po) => {
    if (!file) return setError("Add your invoice as a PDF or photo");
    const fields = { poId: String(po.id), reference: f.reference, issueDate: f.issueDate, net: f.net, vat: f.vat };
    setBusy(true); setError(null); setMsg(null);
    try {
      const r = await api<{ check?: { ok: boolean; over: number }; pos: Po[] }>("/api/crew-app/pos", { form: formWith(fields, file) });
      s.set({ pos: r.pos });
      setMsg(r.check && !r.check.ok ? `Sent. It's ${money(r.check.over)} more than is left on ${po.number}, so the office will check it with you.` : `Sent against ${po.number}.`);
      setOpen(null); setFile(null);
    } catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Invoice ${f.reference} against ${po.number}`, method: "POST", path: "/api/crew-app/pos", form: { fields, files: [{ field: "file", uri: file.uri, name: file.name, type: file.type }] } });
        setMsg("No signal: your invoice is saved on this phone and goes when you're back online.");
        setOpen(null); setFile(null);
      } else setError(errorText(e));
    }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Purchase orders" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <T muted>Put the PO number on your invoice and send it here. Please only invoice once the work&apos;s done.</T>
        {msg && <Card><T>{msg}</T></Card>}
        {!s.data ? <Card><Empty>Loading…</Empty></Card> : s.data.pos.length === 0 ? <Card><Empty>No purchase orders yet. When you&apos;re booked, the PO shows here.</Empty></Card> : s.data.pos.map((p) => (
          <Card key={p.id} style={p.cancelled ? { opacity: 0.6 } : undefined}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><H2>{p.number} · {p.job}</H2><T bold>{money(p.total)}</T></View>
            <T small muted>{p.cancelled ? "Cancelled" : `${p.lines.length} day${p.lines.length === 1 ? "" : "s"}${p.company ? ` · invoice ${p.company}` : ""}${p.invoiced ? ` · ${money(p.left)} left to invoice` : ""}`}</T>
            {p.lines.map((l, i) => <T key={i} small>• {l.description}: {money(l.quantity * l.unitCost)}</T>)}
            {p.invoices.map((i) => (
              <View key={i.id} style={{ gap: 4 }}>
                <Divider />
                <T>Your invoice {i.reference}: {money(i.net + i.vat)}</T>
                <Chip tone={STATE[i.state]?.[1] ?? "plain"}>{STATE[i.state]?.[0] ?? i.state}</Chip>
              </View>
            ))}
            {!p.cancelled && p.left > 0.5 && (open === p.id ? (
              <View style={{ gap: 10 }}>
                <Divider />
                <Field label="Your invoice number" value={f.reference} onChangeText={(v) => setF({ ...f, reference: v })} maxLength={60} />
                <DateField label="Invoice date" value={f.issueDate} onChange={(v) => setF({ ...f, issueDate: v })} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}><Field label="Before VAT (£)" value={f.net} onChangeText={(v) => setF({ ...f, net: v })} keyboardType="decimal-pad" placeholder={p.left.toFixed(2)} /></View>
                  <View style={{ flex: 1 }}><Field label="VAT (if any)" value={f.vat} onChangeText={(v) => setF({ ...f, vat: v })} keyboardType="decimal-pad" placeholder="0.00" /></View>
                </View>
                <Button kind="secondary" icon="paperclip" label={file ? `Added: ${file.name}` : "Add your invoice (PDF or photo)"} onPress={async () => { const x = await pickPhoto(true); if (x) setFile(x); }} />
                <ErrorText>{error}</ErrorText>
                <Button label={`Send against ${p.number}`} onPress={() => send(p)} busy={busy} disabled={!f.reference.trim() || !f.net} />
                <Button kind="secondary" label="Cancel" onPress={() => { setOpen(null); setError(null); }} />
              </View>
            ) : <Button label="Send your invoice" onPress={() => { setOpen(p.id); setF({ reference: "", issueDate: isoDay(new Date()), net: "", vat: "" }); setFile(null); setError(null); }} />)}
          </Card>
        ))}
      </Body>
    </>
  );
}
