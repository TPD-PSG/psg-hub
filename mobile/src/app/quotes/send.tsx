import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, Field, Label, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { dayText } from "@/lib/availability";
import { gbp, type SendCheck } from "@/lib/quotes";

// Send a quote to the client (stage 7d): the check first (who it goes to, the totals, anything short, when
// it was last sent), then the quote's PDF goes by email with your note, and is kept as a sent version.
// Replies come to you.
export default function SendQuoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [c, setC] = useState<SendCheck | null>(null);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ to: string; version: number | null } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try { const r = await api<SendCheck>(`/api/staff-app/hire-quotes/${id}/send`, { method: "POST", json: { check: true } }); if (live) { setC(r); setTo(r.to ?? ""); } }
      catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, [id]);

  const go = async () => {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to.trim())) { setError("Give the client's email address."); return; }
    setBusy(true); setError(null);
    try { setSent(await api<{ to: string; version: number | null }>(`/api/staff-app/hire-quotes/${id}/send`, { method: "POST", json: { to: to.trim(), message } })); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Send the quote" />
      <Body>
        {!c && !error && <Empty>Checking the quote…</Empty>}
        {sent ? (
          <Card>
            <T bold>{`Sent to ${sent.to}`}</T>
            <T muted>{`Kept as v${sent.version ?? "?"}. Replies come to you.`}</T>
            <Button label="Back to the quote" onPress={() => router.back()} />
          </Card>
        ) : c && (
          <>
            <Label>Check before it goes</Label>
            <Card>
              <T bold>{c.subject}</T>
              <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>Total before VAT</T><T bold>{gbp(c.net)}</T></View>
              <View style={{ flexDirection: "row" }}><T muted style={{ flex: 1 }}>With VAT</T><T muted>{gbp(c.gross)}</T></View>
              <Divider />
              <T small muted>{`${c.lines} kit line${c.lines === 1 ? "" : "s"}${c.charges ? `, ${c.charges} other charge${c.charges === 1 ? "" : "s"}` : ""}. PDF: ${c.pdf.name} (${c.pdf.kb} KB).`}</T>
              {c.validUntil && <T small muted>{`Valid until ${dayText(c.validUntil)}.`}</T>}
              {c.lastSent && <T small muted>{`Already sent as v${c.lastSent.number} on ${dayText(c.lastSent.sentAt)}${c.changedSinceSent ? "; it's changed since, so this goes as the next version" : "; nothing has changed since"}.`}</T>}
              {!!c.shortages.length && <T small danger>{`Not enough free: ${c.shortages.map((s) => `${s.name} (${s.free} free, ${s.wanted} wanted)`).join("; ")}. You can still send it, then sub-hire the rest.`}</T>}
              {!c.lines && !c.charges && <T small danger>There&apos;s nothing on this quote yet.</T>}
            </Card>
            <Card>
              <Field label="Send to" value={to} onChangeText={setTo} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder="client@example.com" />
              <Field label="Your note (optional)" value={message} onChangeText={setMessage} multiline placeholder="Without one, it says here is our quote, attached." />
            </Card>
            {!c.mailOn && <T small danger>The Hub can&apos;t send email here: send it from the website.</T>}
            <Button label={busy ? "Sending…" : "Send the quote"} icon="send" onPress={go} busy={busy} disabled={busy || !c.mailOn || (!c.lines && !c.charges)} />
          </>
        )}
        {error && <ErrorText>{error}</ErrorText>}
      </Body>
    </>
  );
}
