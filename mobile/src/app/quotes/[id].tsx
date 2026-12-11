import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, T } from "@/components/ui";
import { theme as t } from "@/lib/theme";
import { api, errorText } from "@/lib/api";
import { dayText, spanText, type KitAvailability } from "@/lib/availability";
import { addProduct, gbp, lineOut, QUOTE_STATUS, setQty, type Quote, type QuoteLine, type RentalsSpace } from "@/lib/quotes";

// One kit quote (stage 7d): its kit with what's free over its dates, quantities, the discount and notes, and
// the totals the Hub works out. Save, copy it to new dates, or send it to the client (checked first). An
// event quote (with sections) or a confirmed hire is shown but changed on the website. Needs a signal.
// Stage 7o: Costs and sub-hires (any status) opens quotes/costs.
export default function QuoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [q, setQ] = useState<Quote | null>(null);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [discount, setDiscount] = useState("");
  const [notes, setNotes] = useState("");
  const [outDate, setOutDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [dirty, setDirty] = useState(false);
  const [space, setSpace] = useState<RentalsSpace | null>(null);
  const [avail, setAvail] = useState<KitAvailability | null>(null);
  const [adding, setAdding] = useState(false);
  const [find, setFind] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [copyOn, setCopyOn] = useState(false);
  const [copyDate, setCopyDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const take = (h: Quote) => {
    setQ(h); setLines(h.lines); setDiscount(h.discountPct ? String(h.discountPct) : ""); setNotes(h.notes ?? "");
    setOutDate(h.outDate.slice(0, 10)); setReturnDate(h.returnDate.slice(0, 10)); setDirty(false);
  };
  const load = useCallback(async () => {
    try { take(await api<Quote>(`/api/rentals/hires/${id}`)); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, [id]);
  // Fresh when shown (e.g. back from sending), unless there are changes not saved yet
  useFocusEffect(useCallback(() => { if (!dirty) load(); }, [load, dirty]));

  const slug = q?.entity.slug ?? null;
  useEffect(() => {
    if (!slug) return;
    let live = true;
    (async () => { try { const r = await api<RentalsSpace>(`/api/spaces/${slug}/rentals`); if (live) setSpace(r); } catch { /* the kit list just won't show */ } })();
    return () => { live = false; };
  }, [slug]);
  // What's free over the quote's dates, not counting this quote
  useEffect(() => {
    if (!slug || !outDate || !returnDate || returnDate < outDate || !q) return;
    let live = true;
    const tm = setTimeout(async () => {
      try { const r = await api<KitAvailability>(`/api/spaces/${slug}/rentals/availability?from=${outDate}&to=${returnDate}&exclude=${q.id}`); if (live) setAvail(r); }
      catch { if (live) setAvail(null); } // too long a hire to check (over 62 days): no warning
    }, 300);
    return () => { live = false; clearTimeout(tm); };
  }, [slug, outDate, returnDate, q]);

  const free = useMemo(() => new Map((avail?.products ?? []).map((p) => [p.id, p.free])), [avail]);
  const wanted = useMemo(() => { const m = new Map<number, number>(); for (const l of lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantity); return m; }, [lines]);
  const editable = !!q && q.status === "quote" && !q.sections.length;
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };

  const save = async (): Promise<boolean> => {
    if (!q) return false;
    const pct = discount.trim() ? Number(discount) : null;
    if (pct != null && (!isFinite(pct) || pct < 0 || pct > 100)) { setError("The discount is 0 to 100%."); return false; }
    if (returnDate < outDate) { setError("The kit can't come back before it goes out."); return false; }
    setBusy(true); setError(null); setNote(null);
    try {
      take(await api<Quote>(`/api/rentals/hires/${q.id}`, { method: "PATCH", json: { lines: lines.map(lineOut), discountPct: pct, notes, outDate, returnDate } }));
      setNote("Saved.");
      setBusy(false);
      return true;
    } catch (e) { setError(errorText(e)); setBusy(false); return false; }
  };
  const copy = async () => {
    if (!q) return;
    setBusy(true); setError(null);
    try {
      const h = await api<Quote>(`/api/rentals/hires/${q.id}/duplicate`, { method: "POST", json: copyDate ? { outDate: copyDate } : {} });
      setCopyOn(false); setBusy(false);
      router.push(`/quotes/${h.id}`);
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const send = async () => { if (!dirty || (await save())) router.push(`/quotes/send?id=${q!.id}`); };

  const products = (space?.products ?? []).filter((p) => !p.archived);
  const cats = [...new Set(products.map((p) => p.category).filter((c): c is string => !!c))].sort();
  const fw = find.trim().toLowerCase();
  const pick = products.filter((p) => (!fw || p.name.toLowerCase().includes(fw) || (p.category ?? "").toLowerCase().includes(fw)) && (!cat || p.category === cat));
  const status = q ? QUOTE_STATUS[q.status] ?? { label: q.status, tone: "plain" as const } : null;
  const lastSent = q?.versions.find((v) => v.sentAt) ?? null;

  return (
    <>
      <BackHeader title={q?.number ?? "Quote"} />
      <Body refreshing={false} onRefresh={dirty ? undefined : load}>
        {!q && !error && <Empty>Loading…</Empty>}
        {q && status && (
          <>
            <Card>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <T bold style={{ flex: 1 }}>{q.title}</T>
                <Chip tone={status.tone}>{status.label}</Chip>
              </View>
              <T>{[q.clientName ?? "No client", q.production?.name].filter(Boolean).join(" · ")}</T>
              {q.clientEmail && <T small muted>{q.clientEmail}</T>}
              {!editable && <T small muted>{q.sections.length ? "An event quote with sections: change it on the website." : `${spanText(q.outDate, q.returnDate)}. It's ${status.label.toLowerCase()}: change it on the website.`}</T>}
              {lastSent && <T small muted>{`Sent as v${lastSent.number} on ${dayText(lastSent.sentAt)}${q.quoteChanged ? "; changed since" : ""}`}</T>}
            </Card>

            {editable && (
              <Card>
                <DateField label="Kit goes out" value={outDate} onChange={change((v: string) => { setOutDate(v); if (v > returnDate) setReturnDate(v); })} />
                <DateField label="Kit comes back" value={returnDate} onChange={change(setReturnDate)} />
              </Card>
            )}

            <Label>{`Kit (${lines.filter((l) => l.accessoryOf == null).length})`}</Label>
            <Card>
              {!lines.length && <Empty>No kit yet.</Empty>}
              {lines.map((l, i) => {
                const f = free.get(l.productId), w = wanted.get(l.productId) ?? 0;
                const short = f != null && w > f ? w - Math.max(0, f) : 0;
                const price = !dirty ? q.totals.priced[i]?.amount : undefined;
                return (
                  <View key={`${l.productId}-${l.accessoryOf ?? "m"}-${i}`} style={{ gap: 4, paddingLeft: l.accessoryOf != null ? 16 : 0 }}>
                    {i > 0 && <Divider />}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T bold={l.accessoryOf == null}>{l.product.name}</T>
                        <T small muted>{[l.accessoryOf != null ? "Accessory, free" : l.product.category, price != null ? gbp(price) : null, f != null ? `${Math.max(0, f)} free` : null].filter(Boolean).join(" · ")}</T>
                      </View>
                      {short > 0 && <Chip tone="danger">{`${short} short`}</Chip>}
                      {editable ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                          <Pressable onPress={() => { setLines(setQty(lines, i, l.quantity - 1)); setDirty(true); }} accessibilityRole="button" accessibilityLabel={`One fewer ${l.product.name}`} hitSlop={8}>
                            <Feather name={l.quantity === 1 ? "trash-2" : "minus-circle"} size={24} color={t.primary} />
                          </Pressable>
                          <T bold>{String(l.quantity)}</T>
                          <Pressable onPress={() => { setLines(setQty(lines, i, l.quantity + 1)); setDirty(true); }} accessibilityRole="button" accessibilityLabel={`One more ${l.product.name}`} hitSlop={8}>
                            <Feather name="plus-circle" size={24} color={t.primary} />
                          </Pressable>
                        </View>
                      ) : <T bold>{`× ${l.quantity}`}</T>}
                    </View>
                  </View>
                );
              })}
              {editable && !adding && <Button label="Add kit" icon="plus" kind="secondary" onPress={() => setAdding(true)} />}
            </Card>

            {editable && adding && (
              <>
                <Label>Add kit</Label>
                <Card>
                  <Field label="Search the kit" value={find} onChangeText={setFind} autoCorrect={false} placeholder="Name or category" />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {cats.map((c) => (
                      <Pressable key={c} onPress={() => setCat(cat === c ? null : c)} accessibilityRole="button" accessibilityState={{ selected: cat === c }}>
                        <Chip tone={cat === c ? "ok" : "plain"}>{c}</Chip>
                      </Pressable>
                    ))}
                  </View>
                  {!space && <Empty>Loading the kit…</Empty>}
                  {space && !pick.length && <Empty>No kit matches.</Empty>}
                  {(fw || cat ? pick : pick.slice(0, 30)).slice(0, 80).map((p, n) => {
                    const f = free.get(p.id) ?? p.units.available, have = wanted.get(p.id) ?? 0;
                    return (
                      <View key={p.id}>
                        {n > 0 && <Divider />}
                        <Pressable onPress={() => { setLines(addProduct(lines, p, products)); setDirty(true); }} accessibilityRole="button" accessibilityLabel={`Add ${p.name}`}
                          style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <T bold>{p.name}</T>
                            <T small muted>{[p.category, p.weekRate != null ? `${gbp(p.weekRate)}/week` : p.dayRate != null ? `${gbp(p.dayRate)}/day` : null, have ? `${have} on this quote` : null].filter(Boolean).join(" · ")}</T>
                          </View>
                          <Chip tone={f - have > 0 ? "ok" : "danger"}>{f - have > 0 ? `${f - have} free` : "None free"}</Chip>
                          <Feather name="plus" size={20} color={t.primary} />
                        </Pressable>
                      </View>
                    );
                  })}
                  {!fw && !cat && pick.length > 30 && <T small muted>Search or pick a category to see the rest.</T>}
                  <Button label="Done adding" kind="secondary" onPress={() => setAdding(false)} />
                </Card>
              </>
            )}

            {!!q.charges.length && (
              <>
                <Label>Other charges</Label>
                <Card>
                  {q.charges.map((c, n) => (
                    <View key={c.id} style={{ gap: 2 }}>
                      {n > 0 && <Divider />}
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <T style={{ flex: 1 }}>{c.description}</T>
                        <T>{gbp(c.quantity * c.unitPrice)}</T>
                      </View>
                    </View>
                  ))}
                  <T small muted>Charges and crew are changed on the website.</T>
                </Card>
              </>
            )}

            {editable && (
              <Card>
                <Field label="Discount on the kit (%)" value={discount} onChangeText={change(setDiscount)} keyboardType="decimal-pad" placeholder="None" />
                <Field label="Notes (just for us, not on the quote)" value={notes} onChangeText={change(setNotes)} multiline />
              </Card>
            )}

            <Label>Totals</Label>
            <Card>
              {dirty ? <T muted>Save to see the new totals.</T> : (
                <>
                  <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>{`Kit (${q.totals.weeks ? `${q.totals.weeks} week${q.totals.weeks === 1 ? "" : "s"}` : `${q.totals.days} day${q.totals.days === 1 ? "" : "s"}`})`}</T><T>{gbp(q.totals.kit)}</T></View>
                  {q.totals.hireDiscount > 0 && <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>{`Discount ${q.discountPct}%`}</T><T>{`−${gbp(q.totals.hireDiscount)}`}</T></View>}
                  {q.totals.charges !== 0 && <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>Other charges</T><T>{gbp(q.totals.charges)}</T></View>}
                  <Divider />
                  <View style={{ flexDirection: "row" }}><T bold style={{ flex: 1 }}>Total before VAT</T><T bold>{gbp(q.totals.net)}</T></View>
                  <View style={{ flexDirection: "row" }}><T muted style={{ flex: 1 }}>{`With VAT (${q.vatRate}%)`}</T><T muted>{gbp(q.totals.gross)}</T></View>
                  {!!q.shortages.length && <T small danger>{`Short: ${q.shortages.map((s) => `${s.name} (${s.free} free, ${s.wanted} wanted)`).join("; ")}`}</T>}
                </>
              )}
            </Card>

            {error && <ErrorText>{error}</ErrorText>}
            {note && !dirty && <T small muted>{note}</T>}
            {editable && dirty && <Button label="Save changes" icon="check" onPress={save} busy={busy} disabled={busy} />}
            <Button label="Costs and sub-hires" icon="truck" kind="secondary" onPress={() => router.push(`/quotes/costs?id=${q.id}`)} disabled={busy} />
            {q.status === "quote" && <Button label="Send to the client" icon="send" kind={dirty ? "secondary" : "primary"} onPress={send} disabled={busy} />}
            {copyOn ? (
              <Card>
                <DateField label="New date the kit goes out" value={copyDate || q.outDate.slice(0, 10)} onChange={setCopyDate} />
                <T small muted>A new quote with the same client, kit, charges and terms, moved to the new dates.</T>
                <Button label="Make the copy" icon="copy" onPress={copy} busy={busy} disabled={busy} />
                <Button label="Not now" kind="secondary" onPress={() => setCopyOn(false)} />
              </Card>
            ) : <Button label="Copy to a new quote" icon="copy" kind="secondary" onPress={() => { setCopyDate(""); setCopyOn(true); }} />}
          </>
        )}
        {!q && error && <ErrorText>{error}</ErrorText>}
      </Body>
    </>
  );
}
