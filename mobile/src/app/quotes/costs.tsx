import { useCallback, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Segments, T } from "@/components/ui";
import { theme as t } from "@/lib/theme";
import { api, errorText } from "@/lib/api";
import { gbp } from "@/lib/quotes";
import { COST_KINDS, COST_UNIT, MILE_RATE, nights, SUB_STATUS, type CostKind, type CostsState, type HireCost, type SubHire, type SubStatus } from "@/lib/hireCosts";

// A hire's costs to us (stage 7o), as the website's panels: sub-hires (kit hired in from other companies,
// suggested from what the hire is short of) and travel and stay (hotels, travel, mileage, per diems,
// expenses). Add, move a sub-hire on (needed → ordered → received → returned), mark a cost booked, or
// remove one. A cost with a client price is charged on the hire too. Needs a signal.
type Hire = { id: number; number: string; title: string; status: string; outDate: string; returnDate: string; totals: { net: number };
  subHires: SubHire[]; shortages: { productId: number; name: string; short: number }[] };
type SubForm = { productId: number | null; description: string; quantity: string; supplierName: string; cost: string };
type CostForm = { kind: CostKind; what: string; crewId: number | null; who: string; date: string; endDate: string; rooms: string; quantity: string; unitCost: string; unitPrice: string; supplierName: string; reference: string };

const today = () => new Date().toISOString().slice(0, 10);
const blankCost = (kind: CostKind, date: string): CostForm => ({ kind, what: "", crewId: null, who: "", date, endDate: "", rooms: "1", quantity: "1", unitCost: kind === "mileage" ? String(MILE_RATE) : "", unitPrice: "", supplierName: "", reference: "" });
const num = (v: string) => (v.trim() === "" ? null : Number(v));
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export default function HireCostsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [h, setH] = useState<Hire | null>(null);
  const [c, setC] = useState<CostsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sub, setSub] = useState<SubForm | null>(null);
  const [cost, setCost] = useState<CostForm | null>(null);

  const load = useCallback(async () => {
    try {
      const [hire, costs] = await Promise.all([api<Hire>(`/api/rentals/hires/${id}`), api<CostsState>(`/api/rentals/hires/${id}/costs`)]);
      setH(hire); setC(costs); setError(null);
    } catch (e) { setError(errorText(e)); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setError(null);
    try { await fn(); after?.(); await load(); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const sure = (title: string, go: () => void) => Alert.alert(title, undefined, [{ text: "Keep it", style: "cancel" }, { text: "Remove", style: "destructive", onPress: go }]);

  const addSub = () => {
    if (!sub) return;
    const cost = num(sub.cost);
    if (cost != null && (!isFinite(cost) || cost < 0)) { setError("The cost is a number of pounds."); return; }
    act(() => api(`/api/rentals/hires/${id}/subhires`, { json: { productId: sub.productId, description: sub.description, quantity: Number(sub.quantity || 1), supplierName: sub.supplierName, cost } }), () => setSub(null));
  };
  const moveSub = (s: SubHire, status: SubStatus) => act(() => api(`/api/rentals/subhires/${s.id}`, { method: "PATCH", json: { status } }));
  const addCost = () => {
    if (!cost) return;
    const body = { kind: cost.kind, what: cost.what, crewId: cost.crewId, who: cost.crewId ? null : cost.who, date: cost.date || null, endDate: cost.kind === "hotel" ? cost.endDate || null : null,
      rooms: cost.kind === "hotel" ? num(cost.rooms) : undefined, quantity: cost.kind === "hotel" ? undefined : num(cost.quantity), unitCost: num(cost.unitCost), unitPrice: num(cost.unitPrice),
      supplierName: cost.supplierName, reference: cost.reference, status: "needed" };
    act(() => api(`/api/rentals/hires/${id}/costs`, { json: body }), () => setCost(null));
  };

  const subTotal = (h?.subHires ?? []).reduce((a, s) => a + (s.cost ?? 0), 0);
  const short = (h?.shortages ?? []).filter((x) => x.short > 0 && !(h?.subHires ?? []).some((s) => s.product?.id === x.productId));
  const n = cost?.kind === "hotel" && cost.date && cost.endDate ? nights(cost.date, cost.endDate) : 0;

  return (
    <>
      <BackHeader title="Costs and sub-hires" />
      <Body refreshing={false} onRefresh={load}>
        {!h && !error && <Empty>Loading…</Empty>}
        {h && c && (
          <>
            <Card>
              <T bold>{h.title}</T>
              <T small muted>{`${h.number} · ${gbp(h.totals.net)} to the client before VAT`}</T>
              <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>Sub-hires</T><T>{gbp(subTotal)}</T></View>
              <View style={{ flexDirection: "row" }}><T style={{ flex: 1 }}>Travel and stay</T><T>{gbp(c.total)}</T></View>
              <Divider />
              <View style={{ flexDirection: "row" }}><T bold style={{ flex: 1 }}>Costs to us</T><T bold>{gbp(subTotal + c.total)}</T></View>
            </Card>

            <Label>{`Sub-hires (${h.subHires.length})`}</Label>
            <Card>
              {!h.subHires.length && <Empty>No kit hired in.</Empty>}
              {h.subHires.map((s, i) => {
                const st = SUB_STATUS[s.status] ?? SUB_STATUS.needed;
                return (
                  <View key={s.id} style={{ gap: 6 }}>
                    {i > 0 && <Divider />}
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T bold>{`${s.description} × ${s.quantity}`}</T>
                        <T small muted>{[s.supplier?.name ?? s.supplierName ?? "No supplier yet", s.cost != null ? gbp(s.cost) : "No cost yet"].join(" · ")}</T>
                      </View>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </View>
                    <View style={{ flexDirection: "row", gap: 16, opacity: busy ? 0.4 : 1 }}>
                      {st.next && <Pressable onPress={() => moveSub(s, st.next!)} disabled={busy} accessibilityRole="button" hitSlop={8}><T bold style={{ color: t.primary }}>{`Mark ${SUB_STATUS[st.next].label.toLowerCase()}`}</T></Pressable>}
                      <Pressable onPress={() => sure(`Remove ${s.description}?`, () => act(() => api(`/api/rentals/subhires/${s.id}`, { method: "DELETE" })))} disabled={busy} accessibilityRole="button" hitSlop={8}><T danger>Remove</T></Pressable>
                    </View>
                  </View>
                );
              })}
              {!!short.length && !sub && (
                <>
                  <T small muted>Short on this hire, so maybe hire in:</T>
                  {short.map((x) => <Button key={x.productId} kind="secondary" icon="plus" label={`${x.name} × ${x.short}`} onPress={() => setSub({ productId: x.productId, description: x.name, quantity: String(x.short), supplierName: "", cost: "" })} />)}
                </>
              )}
              {!sub && <Button kind="secondary" icon="plus" label="Add a sub-hire" onPress={() => setSub({ productId: null, description: "", quantity: "1", supplierName: "", cost: "" })} />}
            </Card>
            {sub && (
              <Card>
                <Field label="What's being hired in" value={sub.description} onChangeText={(v) => setSub({ ...sub, description: v })} placeholder="e.g. 1m truss" />
                <Field label="How many" value={sub.quantity} onChangeText={(v) => setSub({ ...sub, quantity: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" />
                <Field label="From (supplier)" value={sub.supplierName} onChangeText={(v) => setSub({ ...sub, supplierName: v })} />
                <Field label="What it costs us (£, optional)" value={sub.cost} onChangeText={(v) => setSub({ ...sub, cost: v })} keyboardType="decimal-pad" />
                <Button label="Add it" icon="check" onPress={addSub} busy={busy} disabled={busy || !sub.description.trim()} />
                <Button label="Not now" kind="secondary" onPress={() => setSub(null)} />
              </Card>
            )}

            <Label>{`Travel and stay (${c.costs.length})`}</Label>
            <Card>
              {!c.costs.length && <Empty>No travel or stay costs.</Empty>}
              {c.costs.map((x: HireCost, i) => (
                <View key={x.id} style={{ gap: 6 }}>
                  {i > 0 && <Divider />}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T bold>{x.description}</T>
                      <T small muted>{[x.crew?.name ?? x.who, x.hotel?.name, x.date ? (x.endDate ? `${day(x.date)} to ${day(x.endDate)}` : day(x.date)) : null, gbp(x.quantity * x.unitCost), x.unitPrice != null ? `client ${gbp(x.quantity * x.unitPrice)}` : null].filter(Boolean).join(" · ")}</T>
                    </View>
                    <Chip tone={x.status === "booked" ? "ok" : "warn"}>{x.status === "booked" ? "Booked" : "To book"}</Chip>
                  </View>
                  <View style={{ flexDirection: "row", gap: 16, opacity: busy ? 0.4 : 1 }}>
                    <Pressable onPress={() => act(() => api(`/api/rentals/costs/${x.id}`, { method: "PATCH", json: { status: x.status === "booked" ? "needed" : "booked" } }))} disabled={busy} accessibilityRole="button" hitSlop={8}>
                      <T bold style={{ color: t.primary }}>{x.status === "booked" ? "Mark to book" : "Mark booked"}</T>
                    </Pressable>
                    <Pressable onPress={() => sure(`Remove ${x.description}?`, () => act(() => api(`/api/rentals/costs/${x.id}`, { method: "DELETE" })))} disabled={busy} accessibilityRole="button" hitSlop={8}><T danger>Remove</T></Pressable>
                  </View>
                </View>
              ))}
              {!!c.rooms.length && !cost && (
                <>
                  <T small muted>Rooms the crew on this hire may still need:</T>
                  {c.rooms.map((r) => <Button key={`${r.crewId}-${r.checkIn}`} kind="secondary" icon="moon" label={`${r.name}: ${day(r.checkIn)} to ${day(r.checkOut)}`}
                    onPress={() => setCost({ ...blankCost("hotel", r.checkIn), crewId: r.crewId, endDate: r.checkOut })} />)}
                </>
              )}
              {!cost && <Button kind="secondary" icon="plus" label="Add travel or stay" onPress={() => setCost(blankCost("hotel", h.outDate.slice(0, 10) || today()))} />}
            </Card>
            {cost && (
              <Card>
                <Segments value={cost.kind} options={COST_KINDS} onChange={(k) => setCost({ ...blankCost(k, cost.date), crewId: cost.crewId, who: cost.who })} />
                {!!c.people.length && (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {c.people.map((p) => (
                      <Pressable key={p.id} onPress={() => setCost({ ...cost, crewId: cost.crewId === p.id ? null : p.id })} accessibilityRole="button" accessibilityState={{ selected: cost.crewId === p.id }}>
                        <Chip tone={cost.crewId === p.id ? "ok" : "plain"}>{p.name}</Chip>
                      </Pressable>
                    ))}
                  </View>
                )}
                {!cost.crewId && <Field label="Who it's for (optional)" value={cost.who} onChangeText={(v) => setCost({ ...cost, who: v })} />}
                <Field label={cost.kind === "hotel" ? "Hotel" : cost.kind === "travel" ? "What (e.g. train to Glasgow)" : "What"} value={cost.what} onChangeText={(v) => setCost({ ...cost, what: v })} />
                <DateField label={cost.kind === "hotel" ? "Check in" : "Date"} value={cost.date} onChange={(v) => setCost({ ...cost, date: v, endDate: cost.endDate && cost.endDate <= v ? "" : cost.endDate })} />
                {cost.kind === "hotel" ? (
                  <>
                    <DateField label="Check out" value={cost.endDate} onChange={(v) => setCost({ ...cost, endDate: v })} />
                    <Field label="Rooms" value={cost.rooms} onChangeText={(v) => setCost({ ...cost, rooms: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" />
                    {n > 0 && <T small muted>{`${n} night${n === 1 ? "" : "s"}`}</T>}
                  </>
                ) : <Field label={`How many ${COST_UNIT[cost.kind][1]}`} value={cost.quantity} onChangeText={(v) => setCost({ ...cost, quantity: v })} keyboardType="decimal-pad" />}
                <Field label={`What it costs us a ${COST_UNIT[cost.kind][0]} (£)`} value={cost.unitCost} onChangeText={(v) => setCost({ ...cost, unitCost: v })} keyboardType="decimal-pad" />
                <Field label={`Charge the client a ${COST_UNIT[cost.kind][0]} (£, optional)`} hint="Leave empty if it isn't charged on" value={cost.unitPrice} onChangeText={(v) => setCost({ ...cost, unitPrice: v })} keyboardType="decimal-pad" />
                <Field label="Supplier (optional)" value={cost.supplierName} onChangeText={(v) => setCost({ ...cost, supplierName: v })} />
                <Field label="Booking reference (optional)" value={cost.reference} onChangeText={(v) => setCost({ ...cost, reference: v })} autoCorrect={false} />
                <Button label="Add it" icon="check" onPress={addCost} busy={busy} disabled={busy} />
                <Button label="Not now" kind="secondary" onPress={() => setCost(null)} />
              </Card>
            )}
            <T small muted>{"Costs here go in the hire's margin, as on the website. Linking a hotel to the Hotels directory and flagging costs to Finance are done on the website."}</T>
          </>
        )}
        {error && <ErrorText>{error}</ErrorText>}
      </Body>
    </>
  );
}
