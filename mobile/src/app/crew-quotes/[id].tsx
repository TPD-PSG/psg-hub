import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Row, Segments, T, TimeField } from "@/components/ui";
import { theme as t } from "@/lib/theme";
import { api, errorText } from "@/lib/api";
import { gbp, QUOTE_STATUS } from "@/lib/quotes";
import {
  addDay, blankLine, CREW_ACTIVITIES, dayHeading, dayUnitsFor, hoursBetween, lineFrom, lineMoney, lineOut, MILE_RATE, spanOf, venueText, withRate,
  type CrewLine, type CrewQuote, type CrewRate, type VenueAddr,
} from "@/lib/crewQuotes";

// One crew quote (stage 7e), day by day like Flex and the website: a heading for each day with its date, start
// and finish and what they're doing, the crew under it (people × role from the rate card, by the day or every
// hour), each with a box saying if the crew directory has enough free; travel by the mile; the venue, discount
// and notes. Save, copy it to a new first day, or send it to the client (checked first). Needs a signal.
type Travel = { note: string; miles: string; price: string; cost: string };
type Other = { description: string; quantity: number; unitPrice: number; unitCost: number | null };
type Cap = { role: string; date: string; free: number; inDirectory: number; needed: number; short: number };
type VenueRow = { id: number; name: string; city: string | null };
type CrewInfo = { bookings: { id: number; name: string; number: string | null; status: string; needed: number; open: number; poWaiting: number; poApproved: number }[]; jobs: { places: number; booked: number; count: number } };

const isTravel = (d: string) => /^Travel(:|$)/.test(d);
const num = (v: string) => (v.trim() === "" ? null : Number(v));

export default function CrewQuoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [q, setQ] = useState<CrewQuote | null>(null);
  const [lines, setLines] = useState<CrewLine[]>([]);
  const [travel, setTravel] = useState<Travel[]>([]);
  const [others, setOthers] = useState<Other[]>([]);
  const [venue, setVenue] = useState("");
  const [discount, setDiscount] = useState("");
  const [notes, setNotes] = useState("");
  const [dirty, setDirty] = useState(false);
  const [rates, setRates] = useState<CrewRate[]>([]);
  const [caps, setCaps] = useState<Cap[]>([]);
  const [venues, setVenues] = useState<VenueRow[] | null>(null);
  const [venueFind, setVenueFind] = useState("");
  const [editing, setEditing] = useState<number | null>(null); // the line whose role is being picked
  const [copyOn, setCopyOn] = useState(false);
  const [copyDate, setCopyDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [crewInfo, setCrewInfo] = useState<CrewInfo | null>(null);
  const [confirmAsk, setConfirmAsk] = useState(false);
  const [made, setMade] = useState<{ bookingId: number | null; crewMade: number } | null>(null);

  const take = (h: CrewQuote) => {
    const first = h.outDate.slice(0, 10);
    const own = h.charges.filter((c) => c.crewJobId == null && c.costId == null);
    setQ(h);
    // Once confirmed, crew lines are tied to crew jobs: still show them as the days (read-only)
    const crewLines = h.status === "quote" ? own : h.charges.filter((c) => c.costId == null);
    setLines(crewLines.filter((c) => c.crewRole).map((c) => lineFrom(c, first)));
    setTravel(own.filter((c) => !c.crewRole && isTravel(c.description))
      .map((c) => ({ note: c.description.replace(/^Travel:?\s*/, ""), miles: String(c.quantity), price: String(c.unitPrice), cost: c.unitCost == null ? "" : String(c.unitCost) })));
    setOthers(own.filter((c) => !c.crewRole && !isTravel(c.description)).map((c) => ({ description: c.description, quantity: c.quantity, unitPrice: c.unitPrice, unitCost: c.unitCost })));
    setVenue(h.deliveryTo ?? ""); setDiscount(h.discountPct ? String(h.discountPct) : ""); setNotes(h.notes ?? ""); setDirty(false);
  };
  const load = useCallback(async () => {
    try { take(await api<CrewQuote>(`/api/rentals/hires/${id}`)); setError(null); }
    catch (e) { setError(errorText(e)); }
  }, [id]);
  useFocusEffect(useCallback(() => { if (!dirty) load(); }, [load, dirty]));

  const slug = q?.entity.slug ?? null;
  // The one crew rate card: picking a role fills its charge and pay
  useEffect(() => {
    if (!slug) return;
    let live = true;
    (async () => { try { const r = await api<{ rates: CrewRate[] }>(`/api/spaces/${slug}/rentals/crew-rates`); if (live) setRates(r.rates.filter((x) => !x.archived)); } catch { /* type the role and price */ } })();
    return () => { live = false; };
  }, [slug]);
  // Staffing: is there enough crew free for each role on each day (not counting this quote)
  const capKey = JSON.stringify(lines.filter((l) => l.role.trim()).map((l) => [l.role.trim(), l.date, l.people]));
  useEffect(() => {
    if (!slug || !q) return;
    const want = lines.filter((l) => l.role.trim()).map((l) => ({ role: l.role.trim(), date: l.date, days: 1, people: l.people }));
    if (!want.length) return;
    let live = true;
    const tm = setTimeout(async () => {
      try { const r = await api<{ rows: Cap[] }>(`/api/spaces/${slug}/rentals/crew-capacity`, { method: "POST", json: { lines: want, hireId: q.id } }); if (live) setCaps(r.rows); }
      catch { /* no box */ }
    }, 600);
    return () => { live = false; clearTimeout(tm); };
  }, [capKey, slug, q?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- capKey stands for lines

  // Confirmed: the bookings started from it (pick people, send for a PO and send on the booking screen)
  const confirmedId = q && q.status !== "quote" && q.status !== "cancelled" ? q.id : null;
  useFocusEffect(useCallback(() => {
    if (!confirmedId) return;
    let live = true;
    (async () => { try { const r = await api<CrewInfo>(`/api/staff-app/hire-quotes/${confirmedId}/crew`); if (live) setCrewInfo(r); } catch { /* shown on the website */ } })();
    return () => { live = false; };
  }, [confirmedId]));

  const editable = !!q && q.status === "quote" && !q.sections.length;
  const days = useMemo(() => [...new Set(lines.map((l) => l.date))].sort(), [lines]);
  const change = (next: CrewLine[]) => { setLines(next); setDirty(true); };
  const setLine = (i: number, p: Partial<CrewLine>) => change(lines.map((l, j) => {
    if (j !== i) return l;
    let n = { ...l, ...p };
    if (p.role !== undefined) n = withRate(n, rates);
    if (p.unit === "hour" && l.unit !== "hour") { const h = hoursBetween(n.start, n.end); n = { ...n, price: h && l.price ? String(Math.round((Number(l.price) / h) * 100) / 100) : "", pay: h && l.pay ? String(Math.round((Number(l.pay) / h) * 100) / 100) : "" }; }
    return n;
  }));
  // A day's date, times or what they're doing go to every line on it; new times work out the days charged again
  const setDay = (d: string, p: Partial<Pick<CrewLine, "date" | "start" | "end" | "activity">>) => change(lines.map((l) => {
    if (l.date !== d) return l;
    const n = { ...l, ...p };
    if (p.start !== undefined || p.end !== undefined) n.units = String(dayUnitsFor(hoursBetween(n.start, n.end)));
    return n;
  }));
  const capOf = (l: CrewLine) => caps.find((c) => c.role.toLowerCase() === l.role.trim().toLowerCase() && c.date === l.date);

  // Venues from the directory, loaded once someone looks for one
  useEffect(() => {
    if (!venueFind.trim() || venues) return;
    let live = true;
    (async () => { try { const v = await api<VenueRow[]>("/api/venues?list=1"); if (live) setVenues(Array.isArray(v) ? v : []); } catch { if (live) setVenues([]); } })();
    return () => { live = false; };
  }, [venueFind, venues]);
  const venueHits = venueFind.trim() && venues ? venues.filter((v) => `${v.name} ${v.city ?? ""}`.toLowerCase().includes(venueFind.trim().toLowerCase())).slice(0, 6) : [];
  const pickVenue = async (v: VenueRow) => {
    try { const full = await api<VenueAddr>(`/api/venues/${v.id}`); setVenue(venueText(full)); }
    catch { setVenue(v.name); }
    setVenueFind(""); setDirty(true);
  };

  async function save(): Promise<boolean> {
    if (!q) return false;
    const blank = lines.find((l) => !l.role.trim());
    if (blank) { setError(`${dayHeading(blank.date)}: say what each crew role is, or remove the line`); return false; }
    const noTimes = lines.find((l) => l.unit === "hour" && !hoursBetween(l.start, l.end));
    if (noTimes) { setError(`${noTimes.role}: give ${dayHeading(noTimes.date)} a start and finish to charge by the hour`); return false; }
    const d = num(discount);
    if (d != null && (!isFinite(d) || d < 0 || d > 100)) { setError("The discount is 0 to 100%"); return false; }
    setBusy(true); setError(null); setNote(null);
    try {
      const charges = [
        ...lines.map(lineOut),
        ...travel.filter((x) => Number(x.miles) > 0).map((x) => ({ description: x.note.trim() ? `Travel: ${x.note.trim()}` : "Travel", quantity: Number(x.miles), unitPrice: Number(x.price) || 0, unitCost: num(x.cost) })),
        ...others,
      ];
      take(await api<CrewQuote>(`/api/rentals/hires/${q.id}`, { method: "PATCH", json: {
        ...spanOf(lines, q.outDate.slice(0, 10)), deliveryTo: venue.trim() || null, discountPct: d, notes, charges,
      } }));
      setNote("Saved.");
      return true;
    } catch (e) { setError(errorText(e)); return false; }
    finally { setBusy(false); }
  }

  // Confirmed, as on the website: the crew lines become crew jobs, and a booking is started at Quote (nobody's told yet)
  async function confirmJob() {
    if (!q) return;
    setBusy(true); setError(null); setNote(null);
    try {
      const h = await api<CrewQuote & { bookingId: number | null; crewMade: number }>(`/api/rentals/hires/${q.id}`, { method: "PATCH", json: { status: "confirmed" } });
      take(h); setConfirmAsk(false); setMade({ bookingId: h.bookingId, crewMade: h.crewMade });
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  async function copy() {
    if (!q || !copyDate) return;
    setBusy(true); setError(null);
    try {
      const h = await api<{ id: number }>(`/api/rentals/hires/${q.id}/duplicate`, { method: "POST", json: { outDate: copyDate } });
      setCopyOn(false); router.replace(`/crew-quotes/${h.id}`);
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  }

  if (!q) return (<><BackHeader title="Crew quote" /><Body>{error ? <ErrorText>{error}</ErrorText> : <Empty>Loading…</Empty>}</Body></>);
  const st = QUOTE_STATUS[q.status] ?? { label: q.status, tone: "plain" as const };
  const fixed = q.charges.filter((c) => (c.crewJobId != null || c.costId != null) && !(q.status !== "quote" && c.costId == null && c.crewRole));
  const crewTotal = lines.reduce((a, l) => a + lineMoney(l).total, 0);
  const travelTotal = travel.reduce((a, x) => a + (Number(x.miles) || 0) * (Number(x.price) || 0), 0);

  return (
    <>
      <BackHeader title={q.number} />
      <Body refreshing={busy} onRefresh={dirty ? undefined : load}>
        <Card>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T bold style={{ flex: 1 }}>{q.title}</T>
            <Chip tone={st.tone}>{st.label}</Chip>
          </View>
          <T small muted>{[q.clientName ?? "No client", q.production?.name].filter(Boolean).join(" · ")}</T>
          {!editable && <T small muted>{q.sections.length ? "This quote has sections: change it on the website." : "Confirmed: its crew are booked as crew jobs; change it on the website."}</T>}
        </Card>

        <Card>
          <Label>Venue or site</Label>
          {editable ? (
            <>
              <Field label="Find a venue in Venues" value={venueFind} onChangeText={setVenueFind} placeholder="Name or town" autoCorrect={false} />
              {venueHits.map((v) => (
                <Pressable key={v.id} onPress={() => pickVenue(v)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                  <T style={{ color: t.primary }}>{v.name}{v.city ? ` · ${v.city}` : ""}</T>
                </Pressable>
              ))}
              <Field label="Venue / site (as on the quote)" value={venue} onChangeText={(v) => { setVenue(v); setDirty(true); }} multiline />
            </>
          ) : <T>{venue || "None given"}</T>}
        </Card>

        {days.map((d) => {
          const on = lines.map((l, i) => ({ l, i })).filter((x) => x.l.date === d);
          const first = on[0].l;
          const same = (k: "start" | "end" | "activity") => (on.every((x) => x.l[k] === first[k]) ? first[k] : "");
          const total = on.reduce((a, x) => a + lineMoney(x.l).total, 0);
          return (
            <Card key={d}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <T bold style={{ flex: 1 }}>{dayHeading(d)}</T>
                <T bold>{gbp(total)}</T>
              </View>
              {editable && (
                <>
                  <DateField label="Date" value={d} onChange={(v) => { if (v !== d && !days.includes(v)) setDay(d, { date: v }); }} />
                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <TimeField label="Start" value={same("start")} onChange={(v) => setDay(d, { start: v })} />
                    <TimeField label="Finish" value={same("end")} onChange={(v) => setDay(d, { end: v })} />
                  </View>
                  <Label>What they&apos;re doing</Label>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {CREW_ACTIVITIES.map((a) => (
                      <Pressable key={a} onPress={() => setDay(d, { activity: same("activity") === a ? "" : a })} accessibilityRole="button" accessibilityState={{ selected: same("activity") === a }}>
                        <Chip tone={same("activity") === a ? "ok" : "plain"}>{a}</Chip>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              {!editable && <T small muted>{[first.start && first.end ? `${first.start}–${first.end}` : null, first.activity || null].filter(Boolean).join(" · ")}</T>}
              <Divider />
              {on.map(({ l, i }) => {
                const m = lineMoney(l), cap = capOf(l), hourly = l.unit === "hour";
                const picks = editing === i ? rates.filter((r) => r.role.toLowerCase().includes(l.role.trim().toLowerCase()) && r.role.toLowerCase() !== l.role.trim().toLowerCase()).slice(0, 6) : [];
                return (
                  <View key={i} style={{ gap: 6, paddingVertical: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <T bold style={{ flex: 1 }}>{l.people} × {l.role || "New role"}</T>
                      {cap && (cap.inDirectory === 0 ? <Chip tone="danger">No one does this</Chip>
                        : cap.short > 0 ? <Chip tone="danger">{`${cap.short} short`}</Chip> : <Chip tone="ok">{`${cap.free} free`}</Chip>)}
                      <T bold>{gbp(m.total)}</T>
                    </View>
                    {editable ? (
                      <>
                        <Field label="Role" value={l.role} onFocus={() => setEditing(i)} onChangeText={(v) => setLine(i, { role: v })} placeholder="e.g. Stage crew" autoCorrect={false} />
                        {picks.length > 0 && (
                          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                            {picks.map((r) => (
                              <Pressable key={r.id} onPress={() => { setLine(i, { role: r.role }); setEditing(null); }} accessibilityRole="button"><Chip>{r.role}</Chip></Pressable>
                            ))}
                          </View>
                        )}
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                          <T small muted>People</T>
                          <Pressable onPress={() => setLine(i, { people: Math.max(1, l.people - 1) })} accessibilityRole="button" accessibilityLabel="One fewer person" hitSlop={8}><Feather name="minus-circle" size={24} color={t.primary} /></Pressable>
                          <T bold>{l.people}</T>
                          <Pressable onPress={() => setLine(i, { people: Math.min(200, l.people + 1) })} accessibilityRole="button" accessibilityLabel="One more person" hitSlop={8}><Feather name="plus-circle" size={24} color={t.primary} /></Pressable>
                          <View style={{ flex: 1 }} />
                          <Pressable onPress={() => change(lines.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`Remove ${l.role || "this line"}`} hitSlop={8}><Feather name="trash-2" size={20} color={t.danger} /></Pressable>
                        </View>
                        <Segments value={l.unit} onChange={(v) => { if (v === "hour" && !m.hours) { setError("Give the day a start and finish to charge by the hour"); return; } setLine(i, { unit: v }); }}
                          options={[{ value: "day", label: "Day rate" }, { value: "hour", label: "Every hour" }]} />
                        <View style={{ flexDirection: "row", gap: 10 }}>
                          <View style={{ flex: 1 }}><Field label={hourly ? "£ an hour" : "£ a day"} value={l.price} onChangeText={(v) => setLine(i, { price: v })} keyboardType="decimal-pad" /></View>
                          {!hourly && <View style={{ flex: 1 }}><Field label="Days charged" hint="½ up to 5 hours, 1 up to 10" value={l.units} onChangeText={(v) => setLine(i, { units: v })} keyboardType="decimal-pad" /></View>}
                        </View>
                        <T small muted>{hourly ? `${m.hours ?? 0} hours × ${gbp(Number(l.price) || 0)} × ${l.people}` : `${l.people} × ${l.units || 1} day × ${gbp(Number(l.price) || 0)}`}</T>
                      </>
                    ) : (
                      <T small muted>{hourly ? `${m.hours} hours at ${gbp(Number(l.price) || 0)} an hour` : `${gbp(Number(l.price) || 0)} a day${l.units !== "1" ? `, ${l.units} days charged` : ""}`}</T>
                    )}
                  </View>
                );
              })}
              {editable && (
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <Button kind="secondary" icon="user-plus" label="Add crew to this day" onPress={() => { change([...lines, blankLine(d, first)]); setEditing(lines.length); }} />
                  <Button kind="secondary" icon="x" label="Remove day" onPress={() => change(lines.filter((l) => l.date !== d))} />
                </View>
              )}
            </Card>
          );
        })}
        {editable && (
          <Button kind="secondary" icon="calendar" label={days.length ? "Add a day (copies the last day's crew)" : "Add the first day"}
            onPress={() => {
              const last = days.at(-1);
              if (!last) { change([blankLine(q.outDate.slice(0, 10))]); setEditing(0); return; }
              change([...lines, ...lines.filter((l) => l.date === last).map((l) => ({ ...l, date: addDay(last, 1) }))]);
            }} />
        )}
        {!days.length && !editable && <Empty>No crew on this quote.</Empty>}

        {(editable || travel.length > 0) && (
          <Card>
            <Label>Travel by the mile</Label>
            {travel.map((x, i) => {
              const set = (p: Partial<Travel>) => { setTravel(travel.map((y, j) => (j === i ? { ...y, ...p } : y))); setDirty(true); };
              return editable ? (
                <View key={i} style={{ gap: 6 }}>
                  <Field label="What" value={x.note} onChangeText={(v) => set({ note: v })} placeholder="e.g. Van, Stoke to Wembley and back" />
                  <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
                    <View style={{ flex: 1 }}><Field label="Miles" value={x.miles} onChangeText={(v) => set({ miles: v })} keyboardType="decimal-pad" /></View>
                    <View style={{ flex: 1 }}><Field label="£ a mile" value={x.price} onChangeText={(v) => set({ price: v })} keyboardType="decimal-pad" /></View>
                    <Pressable onPress={() => { setTravel(travel.filter((_, j) => j !== i)); setDirty(true); }} accessibilityRole="button" accessibilityLabel="Remove this travel" hitSlop={8} style={{ paddingBottom: 12 }}>
                      <Feather name="trash-2" size={20} color={t.danger} />
                    </Pressable>
                  </View>
                  <T small muted>{gbp((Number(x.miles) || 0) * (Number(x.price) || 0))}</T>
                  <Divider />
                </View>
              ) : <T key={i}>{x.note || "Travel"} · {x.miles} miles · {gbp((Number(x.miles) || 0) * (Number(x.price) || 0))}</T>;
            })}
            {editable && <Button kind="secondary" icon="truck" label="Add travel" onPress={() => { setTravel([...travel, { note: "", miles: "", price: String(MILE_RATE), cost: String(MILE_RATE) }]); setDirty(true); }} />}
          </Card>
        )}

        {(others.length > 0 || fixed.length > 0) && (
          <Card>
            <Label>Other charges</Label>
            {[...others, ...fixed].map((c, i) => <T key={i} small>{c.description} · {c.quantity} × {gbp(c.unitPrice)}</T>)}
            <T small muted>Changed on the website.</T>
          </Card>
        )}

        <Card>
          {editable ? (
            <>
              <Field label="Discount (%)" value={discount} onChangeText={(v) => { setDiscount(v); setDirty(true); }} keyboardType="decimal-pad" placeholder="None" />
              <Field label="Notes on the quote" value={notes} onChangeText={(v) => { setNotes(v); setDirty(true); }} multiline />
            </>
          ) : notes ? <T small>{notes}</T> : null}
          <Divider />
          {dirty ? (
            <>
              <T>Crew {gbp(crewTotal)}{travelTotal ? ` · travel ${gbp(travelTotal)}` : ""}</T>
              <T small muted>Save to see the quote&apos;s totals.</T>
            </>
          ) : (
            <>
              {q.totals.hireDiscount > 0 && <T small muted>Discount −{gbp(q.totals.hireDiscount)}</T>}
              <T>Net {gbp(q.totals.net)} · VAT {gbp(q.totals.vat)}</T>
              <T bold>Total {gbp(q.totals.gross)}</T>
            </>
          )}
        </Card>

        {error && <ErrorText>{error}</ErrorText>}
        {note && <T small muted>{note}</T>}
        {editable && <Button label={busy ? "Saving…" : "Save changes"} icon="check" busy={busy} disabled={!dirty} onPress={save} />}
        {q.status === "quote" && (
          <Button kind="secondary" icon="send" label="Send to the client" disabled={busy || !lines.length}
            onPress={async () => { if (dirty && !(await save())) return; router.push(`/quotes/send?id=${q.id}`); }} />
        )}
        {q.status === "quote" && !q.sections.length && lines.length > 0 && (
          confirmAsk ? (
            <Card>
              <T bold>Confirm the job?</T>
              <T small muted>The crew lines become crew jobs to fill, and a booking is started in Crew › Bookings at Quote. Nobody&apos;s told until you send it.</T>
              <Button label="Yes, confirm it" icon="check-circle" busy={busy} disabled={dirty} onPress={confirmJob} />
              <Button kind="secondary" label="Not yet" onPress={() => setConfirmAsk(false)} />
            </Card>
          ) : <Button kind="secondary" icon="check-circle" label={dirty ? "Save, then confirm the job" : "Confirm the job (the client said yes)"} disabled={dirty || busy} onPress={() => setConfirmAsk(true)} />
        )}
        {made && (
          <Card>
            <T bold>Confirmed.</T>
            <T small>{made.crewMade ? `${made.crewMade} crew job${made.crewMade === 1 ? "" : "s"} to fill. ` : ""}{made.bookingId ? "A booking has been started at Quote: pick people, send for a PO and send it there." : ""}</T>
            {made.bookingId && <Button label="Open the crew booking" icon="users" onPress={() => router.push(`/booking/${made.bookingId}`)} />}
          </Card>
        )}
        {crewInfo && !made && (crewInfo.bookings.length > 0 || crewInfo.jobs.count > 0) && (
          <Card>
            <Label>Crew</Label>
            {crewInfo.bookings.map((b) => (
              <Row key={b.id} icon="users" title={b.number ? `${b.number} · ${b.name}` : b.name}
                sub={[b.open ? `${b.open} of ${b.needed} to fill` : "All places filled", b.poWaiting ? `${b.poWaiting} PO${b.poWaiting === 1 ? "" : "s"} waiting for Finance` : null, b.poApproved ? `${b.poApproved} PO${b.poApproved === 1 ? "" : "s"} approved` : null].filter(Boolean).join(" · ")}
                onPress={() => router.push(`/booking/${b.id}`)} />
            ))}
            {!crewInfo.bookings.length && <T small muted>{crewInfo.jobs.booked} of {crewInfo.jobs.places} crew booked. Fill its crew jobs on the website.</T>}
          </Card>
        )}
        {copyOn ? (
          <Card>
            <DateField label="The copy's first day" value={copyDate} onChange={setCopyDate} />
            <T small muted>Every day moves with it; the copy is a new quote.</T>
            <Button label="Make the copy" icon="copy" busy={busy} disabled={!copyDate} onPress={copy} />
          </Card>
        ) : (
          <Button kind="secondary" icon="copy" label="Copy to a new first day" onPress={() => { setCopyOn(true); setCopyDate(q.outDate.slice(0, 10)); }} />
        )}
      </Body>
    </>
  );
}
