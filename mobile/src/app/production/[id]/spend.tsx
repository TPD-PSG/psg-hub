import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, ErrorText, Field, H2, Label, Segments, T } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { staffDo } from "@/lib/staff";
import { PHASES, showKey, type ShowBudget } from "@/lib/pmShows";

// Add spend to a budget line (stage 6): what it was, who from, net and gross, the phase and a PO number.
// Saved through the Hub's own route; with no signal it's kept and sent later.
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[£,\s]/g, "")));

export default function AddSpend() {
  const { id, line } = useLocalSearchParams<{ id: string; line: string }>();
  const b = useSaved<ShowBudget>(showKey(id, "budget"), `/api/staff-app/shows/${id}/budget`);
  const l = b.data?.departments.flatMap((d) => d.lines.map((x) => ({ ...x, dept: d.name }))).find((x) => String(x.id) === line);
  const [f, setF] = useState({ description: "", supplier: "", net: "", gross: "", poNumber: "", notes: "" });
  const [phase, setPhase] = useState<string>("Capitalisation");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const net = num(f.net), gross = num(f.gross);
  const bad = !f.description.trim() ? "Say what it was for" : net == null || isNaN(net) ? "Put the net cost" : gross != null && isNaN(gross) ? "The gross cost isn't a number" : null;

  const save = async () => {
    if (bad) { setError(bad); return; }
    setBusy(true); setError(null);
    try {
      await staffDo(`/api/budget-lines/${line}/expenses`, "POST", {
        description: f.description.trim(), supplier: f.supplier.trim() || null, committed: net, spent: gross ?? 0, phase,
        poNumber: f.poNumber.trim() || null, notes: f.notes.trim() || null,
      }, `Spend on ${l?.description ?? "a budget line"}: ${f.description.trim()}`);
      setBusy(false);
      router.back();
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };

  return (
    <>
      <BackHeader title="Add spend" />
      <Body>
        <Card>
          <H2>{l ? l.description : "Budget line"}</H2>
          {l && <T small muted>{l.dept} · {l.words}</T>}
        </Card>
        <Card>
          <Field label="What was it for?" value={f.description} onChangeText={set("description")} placeholder="Timber for the set" />
          <Field label="Supplier (optional)" value={f.supplier} onChangeText={set("supplier")} />
          <Field label="Net cost (£)" value={f.net} onChangeText={set("net")} keyboardType="decimal-pad" hint="This is what counts against the line." />
          <Field label="Gross cost (£, optional)" value={f.gross} onChangeText={set("gross")} keyboardType="decimal-pad" />
          <Label>Phase</Label>
          <Segments value={phase} onChange={setPhase} options={PHASES.map((p) => ({ value: p.value, label: p.label }))} />
          <Field label="PO number (optional)" value={f.poNumber} onChangeText={set("poNumber")} autoCapitalize="characters" />
          <Field label="Notes (optional)" value={f.notes} onChangeText={set("notes")} multiline />
          <ErrorText>{error}</ErrorText>
          <Button icon="plus" label="Add it" onPress={save} busy={busy} disabled={!!bad} />
          <T small muted>With no signal it&apos;s kept on the phone and added when you&apos;re back online.</T>
        </Card>
      </Body>
    </>
  );
}
