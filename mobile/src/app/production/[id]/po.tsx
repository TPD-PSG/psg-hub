import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Divider, ErrorText, Field, H2, Label, Row, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { pounds, showKey, type ShowBudget } from "@/lib/pmShows";

// Raise a PO against a budget line (stage 6): the supplier (from the Hub's list, or typed), what's being
// bought, and whether to put it on the line as spend now. It goes to Finance to approve, as every PSG PO
// does. Needs signal (the supplier list and the PO number come from the Hub).
type Supplier = { id: number; name: string };
type L = { description: string; quantity: string; unitCost: string };
const blank: L = { description: "", quantity: "1", unitCost: "" };
const n = (v: string) => Number(v.replace(/[£,\s]/g, ""));

export default function RaisePo() {
  const { id, line } = useLocalSearchParams<{ id: string; line: string }>();
  const b = useSaved<ShowBudget>(showKey(id, "budget"), `/api/staff-app/shows/${id}/budget`);
  const l = b.data?.departments.flatMap((d) => d.lines.map((x) => ({ ...x, dept: d.name }))).find((x) => String(x.id) === line);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Supplier[]>([]);
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [lines, setLines] = useState<L[]>([{ ...blank }]);
  const [notes, setNotes] = useState("");
  const [addToBudget, setAdd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; statusLabel: string; total: number } | null>(null);

  useEffect(() => {
    if (supplier || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      api<{ suppliers: Supplier[] }>(`/api/staff-app/suppliers?q=${encodeURIComponent(q.trim())}`).then((r) => { if (live) setFound(r.suppliers); }).catch(() => { if (live) setFound([]); });
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q, supplier]);

  const filled = lines.filter((x) => x.description.trim());
  const total = filled.reduce((s, x) => s + (n(x.quantity) || 0) * (n(x.unitCost) || 0), 0);
  const bad = !supplier && !q.trim() ? "Pick or type the supplier" : !filled.length ? "Add what you're ordering" : filled.some((x) => !(n(x.quantity) > 0) || isNaN(n(x.unitCost)) || x.unitCost.trim() === "") ? "Each line needs a quantity and a price" : null;
  const setLine = (i: number, k: keyof L) => (v: string) => setLines(lines.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const raise = async () => {
    if (bad) { setError(bad); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<{ po: { number: string; statusLabel: string; total: number } }>(`/api/staff-app/shows/${id}/po`, {
        json: {
          lineId: Number(line), supplierId: supplier?.id ?? null, supplierName: supplier ? null : q.trim(), notes: notes.trim() || null, addToBudget,
          lines: filled.map((x) => ({ description: x.description.trim(), quantity: n(x.quantity), unitCost: n(x.unitCost) })),
        },
      });
      setDone(r.po);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done) return (
    <>
      <BackHeader title="PO raised" />
      <Body>
        <Card>
          <H2>{done.number}</H2>
          <T>{pounds(done.total)} to {supplier?.name ?? q.trim()}</T>
          <T muted>{done.statusLabel}. Finance are told, and you&apos;ll see it change on the show&apos;s budget.</T>
          {addToBudget && <T small muted>It&apos;s on {l?.description ?? "the line"} as spend, with the PO number.</T>}
          <Button label="Back to the budget" onPress={() => router.back()} />
        </Card>
      </Body>
    </>
  );

  return (
    <>
      <BackHeader title="Raise a PO" />
      <Body>
        <Card>
          <H2>{l ? l.description : "Budget line"}</H2>
          {l && <T small muted>{l.dept} · {l.words}</T>}
        </Card>
        <Label>Supplier</Label>
        <Card>
          {supplier ? (
            <Row icon="truck" title={supplier.name} sub="Tap to change" onPress={() => { setSupplier(null); setFound([]); }} />
          ) : (
            <>
              <Field label="Search or type a new one" value={q} onChangeText={setQ} autoCorrect={false} />
              {q.trim().length >= 2 && found.map((x) => <Row key={x.id} icon="truck" title={x.name} onPress={() => setSupplier(x)} />)}
              {q.trim().length >= 2 && !found.some((x) => x.name.toLowerCase() === q.trim().toLowerCase()) && <T small muted>Not in the list? It&apos;s raised to &quot;{q.trim()}&quot; and Finance add the supplier.</T>}
            </>
          )}
        </Card>
        <Label>What you&apos;re ordering</Label>
        <Card>
          {lines.map((x, i) => (
            <View key={i} style={{ gap: 6 }}>
              {i > 0 && <Divider />}
              <Field label={`Line ${i + 1}`} value={x.description} onChangeText={setLine(i, "description")} placeholder="What it is" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Quantity" value={x.quantity} onChangeText={setLine(i, "quantity")} keyboardType="decimal-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Price each (£ net)" value={x.unitCost} onChangeText={setLine(i, "unitCost")} keyboardType="decimal-pad" /></View>
              </View>
            </View>
          ))}
          <Button kind="secondary" icon="plus" label="Another line" onPress={() => setLines([...lines, { ...blank }])} />
          <T bold>Total {pounds(total)} net</T>
        </Card>
        <Card>
          <Field label="Notes for Finance (optional)" value={notes} onChangeText={setNotes} multiline />
          <Toggle label="Put it on the budget line now" sub="As spend with the PO number, so the line shows it straight away" value={addToBudget} onChange={setAdd} />
          <ErrorText>{error}</ErrorText>
          <Button icon="send" label="Raise it and send to Finance" onPress={raise} busy={busy} disabled={!!bad} />
        </Card>
      </Body>
    </>
  );
}
