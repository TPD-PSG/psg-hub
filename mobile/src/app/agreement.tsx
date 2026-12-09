import { useState } from "react";
import { BackHeader, Body, Button, Card, Empty, ErrorText, Field, H2, SavedLine, Segments, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";

// The self-billing agreement (stage 3): the wording, then VAT-registered or not, full name, a tick,
// and Sign. Once signed it shows what was signed and when. Crew only: freelancers invoice us. Needs signal.
type Data = { type: string; state: string; label: string; canBill: boolean; due: string | null; wording: string | null; signed: { name: string; at: string; vatRegistered: boolean; vatNumber: string | null } | null };
const long = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function AgreementScreen() {
  const s = useSaved<Data>("crew-agreement", "/api/crew-app/agreement");
  const [f, setF] = useState({ name: "", agree: false, vat: "" as "" | "yes" | "no", vatNumber: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = s.data;
  const sign = async () => {
    if (!f.vat) return setError("Say whether you're VAT-registered");
    setBusy(true); setError(null);
    try { s.set(await api<Data>("/api/crew-app/agreement", { json: { name: f.name, agree: f.agree, vatRegistered: f.vat === "yes", vatNumber: f.vatNumber } })); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  if (!d) return (<><BackHeader title="Self-billing agreement" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>Loading…</Empty></Card></Body></>);
  const needsSign = d.type === "crew" && d.state !== "signed" && d.state !== "no_wording";
  return (
    <>
      <BackHeader title="Self-billing agreement" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {d.type !== "crew" ? <Card><T>You invoice us yourself, so there&apos;s no self-billing agreement to sign.</T></Card> : (
          <>
            <T muted>We make your invoices for you after each pay run, so you don&apos;t have to. The law needs us both to agree to that in writing: this is that agreement.</T>
            {d.state === "no_wording" ? <Card><Empty>The agreement isn&apos;t ready yet. We&apos;ll let you know when it is.</Empty></Card> : (
              <>
                {d.signed && (
                  <Card style={{ backgroundColor: d.state === "signed" ? "#ECFDF5" : "#FEF3C7" }}>
                    <T>{d.state === "signed" ? "Signed" : d.state === "new_wording" ? "The agreement has changed since you signed" : "Due for renewal"}: you signed as {d.signed.name} on {long(d.signed.at)}{d.signed.vatRegistered ? `, VAT number ${d.signed.vatNumber}` : ", not VAT-registered"}.{d.due && d.state !== "new_wording" ? ` It runs until ${long(d.due)}.` : ""}{needsSign ? " Please read it and sign again." : ""}</T>
                  </Card>
                )}
                <Card><T>{d.wording}</T></Card>
                {needsSign && (
                  <Card>
                    <H2>Sign</H2>
                    <T small muted>Are you VAT-registered?</T>
                    <Segments value={f.vat || "none"} onChange={(v) => setF({ ...f, vat: v === "none" ? "" : (v as "yes" | "no") })} options={[{ value: "no", label: "No" }, { value: "yes", label: "Yes" }]} />
                    {f.vat === "yes" && <Field label="Your VAT number" value={f.vatNumber} onChangeText={(v) => setF({ ...f, vatNumber: v })} placeholder="GB123456789" autoCapitalize="characters" />}
                    <Field label="Your full name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} autoComplete="name" />
                    <Toggle label="I've read the agreement and I agree to it." value={f.agree} onChange={(v) => setF({ ...f, agree: v })} />
                    <ErrorText>{error}</ErrorText>
                    <Button label="Sign" onPress={sign} busy={busy} disabled={!s.online} />
                    {!s.online && <T small muted>Signing needs signal.</T>}
                  </Card>
                )}
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
