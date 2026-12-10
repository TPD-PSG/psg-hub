import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Empty, ErrorText, Field, Label, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { isoDay } from "@/lib/format";
import { addDays } from "@/lib/availability";
import type { RentalsSpace } from "@/lib/quotes";

// A new kit quote (stage 7d) or crew quote (?kind=crew, 7e): who it's for, its name and dates. It's made as a
// quote (pencilled, holding nothing), then opens to add its kit or crew. Valid for 14 days (a crew quote 3)
// and 20% VAT, as on the website.
export default function NewQuoteScreen() {
  const { space, kind } = useLocalSearchParams<{ space: string; kind?: string }>();
  const crew = kind === "crew"; // a crew-only job (stage 7e): its first day, and the venue
  const [venue, setVenue] = useState("");
  const [d, setD] = useState<RentalsSpace | null>(null);
  const [title, setTitle] = useState("");
  const [clientQ, setClientQ] = useState("");
  const [clientId, setClientId] = useState<number | null>(null);
  const [email, setEmail] = useState("");
  const [prodQ, setProdQ] = useState("");
  const [productionId, setProductionId] = useState<number | null>(null);
  const [outDate, setOutDate] = useState(() => addDays(isoDay(new Date()), 7));
  const [returnDate, setReturnDate] = useState(() => addDays(isoDay(new Date()), 13));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try { const r = await api<RentalsSpace>(`/api/spaces/${space}/rentals`); if (live) setD(r); }
      catch (e) { if (live) setError(errorText(e)); }
    })();
    return () => { live = false; };
  }, [space]);

  const client = d?.clients.find((c) => c.id === clientId) ?? null;
  const production = d?.productions.find((p) => p.id === productionId) ?? null;
  const cw = clientQ.trim().toLowerCase(), pw = prodQ.trim().toLowerCase();
  const clients = cw ? (d?.clients ?? []).filter((c) => c.name.toLowerCase().includes(cw)).slice(0, 8) : [];
  const prods = pw ? (d?.productions ?? []).filter((p) => p.name.toLowerCase().includes(pw)).slice(0, 6) : [];

  const make = async () => {
    if (!title.trim()) { setError("Give the quote a name, e.g. the show or event."); return; }
    if (!client && !clientQ.trim()) { setError("Say who it's for: pick a client or type a name."); return; }
    if (!crew && returnDate < outDate) { setError("The kit can't come back before it goes out."); return; }
    setBusy(true); setError(null);
    try {
      const h = await api<{ id: number }>(`/api/spaces/${space}/rentals/hires`, {
        method: "POST",
        json: {
          title: title.trim(), kind: crew ? "crew" : "hire", outDate, returnDate: crew ? outDate : returnDate, vatRate: 20, validUntil: addDays(isoDay(new Date()), crew ? 3 : 14),
          ...(crew && venue.trim() ? { deliveryTo: venue.trim() } : {}),
          ...(client ? { clientId: client.id } : { clientName: clientQ.trim() }),
          ...(email.trim() ? { clientEmail: email.trim() } : {}),
          ...(productionId ? { productionId } : {}),
        },
      });
      router.replace(crew ? `/crew-quotes/${h.id}` : `/quotes/${h.id}`);
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };

  return (
    <>
      <BackHeader title={crew ? "New crew quote" : "New quote"} />
      <Body>
        {!d && !error && <Empty>Loading…</Empty>}
        {d && (
          <>
            <Card>
              <Field label="What's it for?" value={title} onChangeText={setTitle} placeholder="e.g. Cinderella get-in" />
            </Card>
            <Label>Client</Label>
            <Card>
              {client ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T bold style={{ flex: 1 }}>{client.name}</T>
                  <Button label="Change" kind="secondary" onPress={() => { setClientId(null); setEmail(""); }} />
                </View>
              ) : (
                <>
                  <Field label="Find a client, or type a new name" value={clientQ} onChangeText={setClientQ} autoCorrect={false} />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {clients.map((c) => (
                      <Pressable key={c.id} onPress={() => { setClientId(c.id); setEmail(c.billingEmail ?? ""); }} accessibilityRole="button">
                        <Chip>{c.name}</Chip>
                      </Pressable>
                    ))}
                  </View>
                  {cw && !clients.length && <T small muted>Not a Hub client: the quote uses this name. Add them as a client on the website to keep them.</T>}
                </>
              )}
              <Field label="Their email (for sending the quote)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} placeholder={client ? "Their billing email" : "Optional"} />
            </Card>
            <Label>Show (optional)</Label>
            <Card>
              {production ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T bold style={{ flex: 1 }}>{production.name}</T>
                  <Button label="Change" kind="secondary" onPress={() => setProductionId(null)} />
                </View>
              ) : (
                <>
                  <Field label="Find a show" value={prodQ} onChangeText={setProdQ} autoCorrect={false} />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {prods.map((p) => (
                      <Pressable key={p.id} onPress={() => setProductionId(p.id)} accessibilityRole="button"><Chip>{p.name}</Chip></Pressable>
                    ))}
                  </View>
                </>
              )}
            </Card>
            <Label>Dates</Label>
            <Card>
              {crew ? (
                <>
                  <DateField label="First day" value={outDate} onChange={setOutDate} />
                  <Field label="Venue or site (optional)" value={venue} onChangeText={setVenue} multiline placeholder="Pick from Venues on the next screen, or type it" />
                </>
              ) : (
                <>
                  <DateField label="Kit goes out" value={outDate} onChange={(v) => { setOutDate(v); if (v > returnDate) setReturnDate(v); }} />
                  <DateField label="Kit comes back" value={returnDate} onChange={setReturnDate} />
                </>
              )}
            </Card>
          </>
        )}
        {error && <ErrorText>{error}</ErrorText>}
        {d && <Button label={busy ? "Making it…" : crew ? "Make the quote, then add crew" : "Make the quote, then add kit"} icon="check" onPress={make} disabled={busy} />}
      </Body>
    </>
  );
}
