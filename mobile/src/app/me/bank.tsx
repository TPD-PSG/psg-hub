import { useState } from "react";
import { BackHeader, Body, Button, Card, Chip, ErrorText, Field, H2, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import type { Bank } from "@/lib/meTypes";

// Bank details are only ever sent straight to the Hub, never saved on the phone to send later.
export default function BankScreen() {
  const b = useSaved<{ bank: Bank }>("me-bank", "/api/crew-app/me/bank");
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ accountName: "", sortCode: "", accountNumber: "", receiverType: "PERSON" as "PERSON" | "BUSINESS" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const bank = b.data?.bank;

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ changed: boolean; bank: Bank }>("/api/crew-app/me/bank", { method: "PUT", json: f });
      b.set({ bank: r.bank });
      setEditing(false); setF({ ...f, accountNumber: "" });
      setDone(r.changed ? "Saved. Finance will check them with you before paying into a new account." : "Saved.");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Bank details" />
      <Body>
        {done && <Card><T>{done}</T></Card>}
        {!editing && (
          <Card>
            {bank ? (
              <>
                <H2>{bank.accountName}</H2>
                <T muted>Sort code {bank.sortCode} · account {bank.masked}</T>
                <Chip>{bank.receiverType === "BUSINESS" ? "Business account" : "Personal account"}</Chip>
              </>
            ) : <T muted>{b.data ? "No bank details yet. Add them so you can be paid." : "Loading…"}</T>}
            <Button label={bank ? "Change bank details" : "Add bank details"} onPress={() => { setEditing(true); setDone(null); setF((x) => ({ ...x, accountName: bank?.accountName ?? "" })); }} disabled={!b.online} />
            {!b.online && <T small muted>You need signal to change bank details.</T>}
          </Card>
        )}
        {editing && (
          <Card>
            <Segments value={f.receiverType} onChange={(v) => setF({ ...f, receiverType: v })} options={[{ value: "PERSON", label: "Personal" }, { value: "BUSINESS", label: "Business" }]} />
            <Field label="Name on the account" value={f.accountName} onChangeText={(v) => setF({ ...f, accountName: v })} autoComplete="name" />
            <Field label="Sort code" value={f.sortCode} onChangeText={(v) => setF({ ...f, sortCode: v })} keyboardType="number-pad" placeholder="12-34-56" maxLength={8} />
            <Field label="Account number" value={f.accountNumber} onChangeText={(v) => setF({ ...f, accountNumber: v })} keyboardType="number-pad" maxLength={8} secureTextEntry />
            <ErrorText>{error}</ErrorText>
            <Button label="Save" onPress={save} busy={busy} disabled={!f.accountName || !f.sortCode || !f.accountNumber} />
            <Button kind="secondary" label="Cancel" onPress={() => { setEditing(false); setError(null); }} />
          </Card>
        )}
        <T small muted>Only the last 4 figures are ever shown. A change is checked by Finance before any money goes to the new account.</T>
      </Body>
    </>
  );
}
