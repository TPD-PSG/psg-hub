import { useCallback, useState } from "react";
import { Alert, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, H2, Label, Row, SavedLine, T, Toggle } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, dayRange, fromIso } from "@/lib/format";
import { gbp } from "@/lib/quotes";
import { nights, PAID_BY, stayKey, type Accommodation } from "@/lib/stays";
import { PICK_LABEL, PLAN_LABEL, peopleKey, planKey, type People, type Pick, type PlanView } from "@/lib/staff";

// One crew booking (stage 5): each role with its places to fill and who's on it (with their answers),
// Fill a role (ask if free, pick), send to the people picked (pencil or confirmed), and worked times.
// Picking and sending need signal: the Hub checks clashes and safe working as it does on the website.
const tone = (k: Pick): "ok" | "warn" | "danger" | "plain" =>
  k.status === "declined" || k.answer === "declined" ? "danger" : k.answer === "accepted" || k.status === "times_confirmed" ? "ok" : k.status === "quote" ? "plain" : "warn";
const FILL = ["quote", "pencil", "confirmed", "sheet_sent", "times_confirmed"];

export default function Booking() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = useSaved<PlanView>(planKey(id), `/api/crew/plans/${id}`);
  const k = useSaved<People>(peopleKey(id), `/api/crew/plans/${id}/people`);
  const [tick, setTick] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // Back from filling a role: show who's been picked
  const again = k.refresh;
  // Accommodation (stage 7g): the hotels on this booking and who's staying
  const st = useSaved<Accommodation>(stayKey(id), `/api/crew/plans/${id}/accommodation`);
  const againStays = st.refresh;
  useFocusEffect(useCallback(() => { again(); againStays(); }, [again, againStays]));
  const plan = p.data?.plan, people = k.data;
  const canEdit = !!p.data?.canEdit;
  const dayOf = (dayId: string) => plan?.content.days.find((d) => d.id === dayId);
  const dayWords = (ids: string[]) => ids.map((x) => dayOf(x)).filter(Boolean).map((d) => (d!.date ? dayLabel(fromIso(d!.date)) : d!.label)).join(", ");

  // Send for PO (stage 7f, as the website): a freelancer's PO goes to Finance; once approved they're ready to confirm
  const poOf = (x: Pick) => (x.type === "freelancer" && x.crewId ? people?.pos?.find((o) => o.crewId === x.crewId) ?? null : null);
  const poOk = (x: Pick) => ["approved", "ordered", "delivered"].includes(poOf(x)?.status ?? "");
  const poChip = (x: Pick) => {
    const po = poOf(x);
    if (!po) return null;
    if (po.status === "awaiting_approval") return <Chip tone="warn">PO waiting for Finance</Chip>;
    if (po.status === "draft") return <Chip tone="danger">{`PO sent back${po.sentBack ? `: ${po.sentBack}` : ""}`}</Chip>;
    return <Chip tone="ok">{["confirmed", "sheet_sent", "times_confirmed"].includes(x.status) ? `PO ${po.number} approved` : "PO approved: ready to confirm"}</Chip>;
  };
  const sendForPo = async () => {
    setBusy("po"); setError(null); setDone(null);
    try {
      const r = await api<People & { sent: number; approved: number; noRate: number; skipped: string[] }>(`/api/crew/plans/${id}/po-request`, { json: { pickIds: [...tick] } });
      k.set({ ...people!, picks: r.picks, places: r.places, pos: r.pos });
      setTick(new Set());
      setDone([`${r.sent} PO${r.sent === 1 ? "" : "s"} sent to Finance to approve.`, r.approved ? `${r.approved} already approved.` : "",
        r.noRate ? `${r.noRate} couldn't be raised: no rate for their role yet (add one on Rates and IR35 on the website).` : "",
        r.skipped.length ? `Not sent (not freelancers, or no longer on the job): ${r.skipped.join(", ")}.` : ""].filter(Boolean).join(" "));
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  // Confirming freelancers without an approved PO: warn first, as the website does
  const sendChecked = (as: "pencil" | "confirmed") => {
    const noPo = as === "confirmed" ? (people?.picks ?? []).filter((x) => tick.has(x.id) && x.type === "freelancer" && !poOk(x)).map((x) => x.name) : [];
    if (!noPo.length) { send(as); return; }
    Alert.alert("No approved PO yet", `${noPo.join(", ")} ${noPo.length === 1 ? "has" : "have"} no approved PO yet. Confirm anyway? A PO goes to Finance to approve.`,
      [{ text: "Not yet", style: "cancel" }, { text: "Confirm anyway", onPress: () => send(as) }]);
  };

  const send = async (as: "pencil" | "confirmed") => {
    setBusy(as); setError(null); setDone(null);
    try {
      const r = await api<People & { sent: unknown[]; skipped: string[]; belowLevel: string[] }>(`/api/crew/plans/${id}/send`, { json: { as, pickIds: [...tick] } });
      k.set({ ...people!, picks: r.picks, places: r.places, pos: r.pos });
      setTick(new Set());
      setDone([`Sent to ${r.sent.length} ${r.sent.length === 1 ? "person" : "people"} as ${as === "pencil" ? "a pencil" : "confirmed"}.`, r.skipped.length ? `Not sent (already further on): ${r.skipped.join(", ")}.` : "", r.belowLevel.length ? `Below the role's skill level, so not sent: ${r.belowLevel.join(", ")}.` : ""].filter(Boolean).join(" "));
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const sendable = (people?.picks ?? []).filter((x) => x.status === "quote" || x.status === "pencil");
  const past = !!plan?.firstDay && plan.firstDay <= new Date().toISOString().slice(0, 10);
  return (
    <>
      <BackHeader title={plan?.name ?? "Crew booking"} />
      <Body refreshing={(p.loading || k.loading) && !!plan} onRefresh={() => { p.refresh(); k.refresh(); }}>
        <SavedLine online={p.online} savedAt={p.savedAt} error={p.error ?? k.error} />
        {!plan ? <Card><Empty>Loading…</Empty></Card> : (
          <Card>
            <H2>{plan.name}</H2>
            <T muted>{[plan.number, PLAN_LABEL[plan.status] ?? plan.status].filter(Boolean).join(" · ")}</T>
            <T>{plan.firstDay && plan.lastDay ? dayRange(plan.firstDay, plan.lastDay) : "No dates yet"}{plan.venue ? ` · ${[plan.venue.name, plan.venue.city].filter(Boolean).join(", ")}` : plan.venueText ? ` · ${plan.venueText}` : ""}</T>
            {plan.pm?.name && <T small muted>PM: {plan.pm.name}</T>}
          </Card>
        )}
        <ErrorText>{error}</ErrorText>
        {done && <Card><T>{done}</T></Card>}
        {plan && past && <Card><Row icon="clock" title="Worked times" sub="Confirm the times people worked, for pay" onPress={() => router.push(`/booking/${id}/times`)} /></Card>}

        {plan && people && plan.content.roles.map((r) => {
          const pl = people.places.filter((x) => x.roleId === r.id);
          const open = pl.filter((x) => x.open > 0);
          const on = people.picks.filter((x) => x.roleId === r.id);
          if (!pl.length && !on.length) return null;
          return (
            <View key={r.id} style={{ gap: 8 }}>
              <Label>{r.role}</Label>
              <Card>
                <T muted>{open.length ? `${open.reduce((a, x) => a + x.open, 0)} to fill: ${open.map((x) => `${x.open} on ${dayWords([x.dayId])}`).join(", ")}` : "All places filled"}</T>
                {on.map((x) => (
                  <View key={x.id} style={{ gap: 4 }}>
                    <Divider />
                    <T bold>{x.name}{x.type === "staff" ? " (staff)" : ""}</T>
                    <T small muted>{dayWords(x.dayIds)}</T>
                    <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                      <Chip tone={tone(x)}>{PICK_LABEL[x.status] ?? x.status}</Chip>
                      {x.answer && FILL.includes(x.status) && <Chip tone={x.answer === "accepted" ? "ok" : "danger"}>{x.answer === "accepted" ? "Accepted" : "Said no"}</Chip>}
                      {!x.answer && x.toldAt && FILL.includes(x.status) && x.status !== "quote" && <Chip>No answer yet</Chip>}
                      {poChip(x)}
                    </View>
                    {x.reply && <T small>“{x.reply}”</T>}
                  </View>
                ))}
                {canEdit && plan.status !== "cancelled" && <Button kind={open.length ? "primary" : "secondary"} icon="user-plus" label={open.length ? "Fill places" : "Add someone"} onPress={() => router.push(`/booking/${id}/role/${r.id}`)} />}
              </Card>
            </View>
          );
        })}

        {plan && st.data && (st.data.blocks.length > 0 || st.data.canEdit) && (
          <>
            <Label>Accommodation</Label>
            <Card>
              {!st.data.blocks.length && <Empty>No hotels on this booking. The client usually books them; add the details so the crew see their hotel in the app.</Empty>}
              {st.data.blocks.map((b, i) => (
                <View key={b.id}>
                  {i > 0 && <Divider />}
                  <Row icon="moon" title={b.hotel.name}
                    sub={[`${b.stays.length} staying`, b.stays.length ? `${b.stays.reduce((n, x) => n + nights(x.checkIn, x.checkOut), 0)} nights` : null, b.paidBy ? PAID_BY[b.paidBy] : null].filter(Boolean).join(" · ")}
                    onPress={() => router.push(`/booking/${id}/hotel/${b.id}`)} />
                </View>
              ))}
              {(st.data.totals.us > 0 || st.data.totals.client > 0 || st.data.totals.unsaid > 0) && (
                <T small muted>{[st.data.totals.us ? `We pay ${gbp(st.data.totals.us)}` : null, st.data.totals.client ? `Client pays ${gbp(st.data.totals.client)}` : null, st.data.totals.unsaid ? `Not said ${gbp(st.data.totals.unsaid)}` : null].filter(Boolean).join(" · ")}</T>
              )}
              {(() => { const without = (people?.picks ?? []).filter((x) => !["declined", "released"].includes(x.status) && !st.data!.blocks.some((b) => b.stays.some((s) => s.pickId === x.id))).length;
                return st.data.blocks.length > 0 && without > 0 ? <T small muted>{`${without} on the booking with no hotel here.`}</T> : null; })()}
              {st.data.canEdit && plan.status !== "cancelled" && <Button kind="secondary" icon="plus" label="Add a hotel" onPress={() => router.push(`/booking/${id}/hotel/new`)} />}
            </Card>
          </>
        )}

        {plan && (
          <Card>
            <Row icon="book-open" title="Crew info pack"
              sub={(() => { const n = (people?.picks ?? []).filter((x) => ["confirmed", "sheet_sent", "times_confirmed"].includes(x.status)).length;
                return n ? `Where to go, the schedule, who's on it · ${n} booked` : "Where to go, the schedule, who's on it"; })()}
              onPress={() => router.push(`/booking/${id}/pack`)} />
          </Card>
        )}

        {canEdit && sendable.length > 0 && plan?.status !== "cancelled" && (
          <>
            <Label>Send</Label>
            <Card>
              <T small muted>Tick who to send to. They get an email with their link, and a notification if they have the app. Freelancers can be sent for a PO first: Finance approves it, then confirm them.</T>
              {sendable.map((x) => (
                <Toggle key={x.id} label={x.name} sub={`${plan?.content.roles.find((r) => r.id === x.roleId)?.role ?? ""} · ${PICK_LABEL[x.status]}${x.type === "freelancer" ? ` · freelancer${poOk(x) ? ", PO approved" : poOf(x)?.status === "awaiting_approval" ? ", PO waiting" : ""}` : ""}`} value={tick.has(x.id)}
                  onChange={(v) => setTick((t) => { const n = new Set(t); if (v) n.add(x.id); else n.delete(x.id); return n; })} />
              ))}
              <Button label="Send for PO" icon="file-text" kind="secondary" onPress={sendForPo} busy={busy === "po"}
                disabled={!(people?.picks ?? []).some((x) => tick.has(x.id) && x.type === "freelancer")} />
              <Button label="Send as a pencil" icon="edit-2" kind="secondary" onPress={() => sendChecked("pencil")} disabled={!tick.size} busy={busy === "pencil"} />
              <Button label="Send confirmed" icon="send" onPress={() => sendChecked("confirmed")} disabled={!tick.size} busy={busy === "confirmed"} />
            </Card>
          </>
        )}
      </Body>
    </>
  );
}
