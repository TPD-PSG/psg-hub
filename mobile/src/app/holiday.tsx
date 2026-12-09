import { useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, Segments, T, Toggle } from "@/components/ui";
import { api, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso } from "@/lib/format";

// Holiday (stage 5): your holiday for the year (allowance, booked, waiting, left), book holiday or other
// leave (it goes to your approver, who's told), and your requests with their answers; cancel one.
// The Hub's own leave routes; booking with no signal is kept and sent later.
type Req = { id: number; kind: string; status: string; startDate: string; endDate: string; startHalf: boolean; endHalf: boolean; days: number; note: string | null; decisionNote: string | null; decidedBy: { name: string | null } | null };
type Data = { today: string; year: { from: string; to: string; label: string }; summary: { allowance: number | null; approved: number; pending: number; left: number | null } | null; requests: Req[]; approver: string | null };
const KIND: Record<string, string> = { holiday: "Holiday", toil: "Time off in lieu", sickness: "Sickness", unpaid: "Unpaid leave", other: "Other leave" };
const STATUS: Record<string, [string, "plain" | "warn" | "ok" | "danger"]> = { pending: ["Waiting for an answer", "warn"], approved: ["Approved", "ok"], declined: ["Declined", "danger"], cancelled: ["Cancelled", "plain"] };
const when = (r: Pick<Req, "startDate" | "endDate" | "startHalf" | "endHalf">) => {
  const a = dayLabel(fromIso(r.startDate)), b = dayLabel(fromIso(r.endDate));
  if (r.startDate === r.endDate) return `${a}${r.startHalf ? " (afternoon)" : r.endHalf ? " (morning)" : ""}`;
  return `${a}${r.startHalf ? " from midday" : ""} to ${b}${r.endHalf ? " to midday" : ""}`;
};

export default function Holiday() {
  const s = useSaved<Data>("staff-leave", "/api/leave?tab=mine");
  const [form, setForm] = useState({ kind: "holiday", startDate: "", endDate: "", startHalf: false, endHalf: false, note: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const book = async () => {
    const json = { kind: form.kind, startDate: form.startDate, endDate: form.endDate || form.startDate, startHalf: form.startHalf, endHalf: form.endHalf, note: form.note.trim() || null };
    setBusy("book"); setError(null); setDone(null);
    try {
      await api("/api/leave", { json });
      setDone(s.data?.approver ? `Sent to ${s.data.approver} to approve. You'll be told when they answer.` : "Booked.");
      setForm({ kind: "holiday", startDate: "", endDate: "", startHalf: false, endHalf: false, note: "" });
      s.refresh();
    } catch (e) {
      if (isOffline(e)) { await enqueue({ label: `${KIND[form.kind]}: ${when({ ...json, endDate: json.endDate })}`, method: "POST", path: "/api/leave", json }); setDone("No signal: kept on the phone and sent when you're back online."); }
      else setError(errorText(e));
    }
    setBusy(null);
  };
  const cancel = async (r: Req) => {
    setBusy(`c${r.id}`); setError(null); setDone(null);
    try { await api(`/api/leave/${r.id}`, { method: "PATCH", json: { action: "cancel" } }); s.refresh(); }
    catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const d = s.data;
  const sum = d?.summary;
  const today = d?.today ?? new Date().toISOString().slice(0, 10);
  return (
    <>
      <BackHeader title="Holiday" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {d && (
          <Card>
            <H2>Holiday {d.year.label}</H2>
            {sum?.allowance != null ? (
              <T>{sum.left} days left of {sum.allowance} · {sum.approved} booked{sum.pending ? ` · ${sum.pending} waiting` : ""}</T>
            ) : <T muted>No allowance set in the Hub yet.</T>}
            <T small muted>{d.approver ? `${d.approver.charAt(0).toUpperCase()}${d.approver.slice(1)} approve${d.approver === "the admins" ? "" : "s"} your leave.` : "Nobody approves your leave, so it's booked straight away."}</T>
          </Card>
        )}
        <Label>Book time off</Label>
        <Card>
          <Segments value={form.kind} onChange={(v) => setForm({ ...form, kind: v })} options={[{ value: "holiday", label: "Holiday" }, { value: "toil", label: "In lieu" }, { value: "other", label: "Other" }]} />
          <DateField label="First day off" value={form.startDate} onChange={(v) => setForm({ ...form, startDate: v, endDate: form.endDate && form.endDate < v ? v : form.endDate })} />
          <DateField label="Last day off (blank for one day)" value={form.endDate} onChange={(v) => setForm({ ...form, endDate: v })} />
          <Toggle label="Start at midday" sub="Morning at work on the first day" value={form.startHalf} onChange={(v) => setForm({ ...form, startHalf: v, endHalf: v && (!form.endDate || form.endDate === form.startDate) ? false : form.endHalf })} />
          {form.endDate && form.endDate !== form.startDate ? <Toggle label="Back at midday" sub="Afternoon at work on the last day" value={form.endHalf} onChange={(v) => setForm({ ...form, endHalf: v })} /> : null}
          <Field label="Note (optional)" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} maxLength={500} />
          <ErrorText>{error}</ErrorText>
          <Button label={d?.approver ? "Ask for it" : "Book it"} icon="sun" onPress={book} disabled={!form.startDate} busy={busy === "book"} />
          {done && <T>{done}</T>}
        </Card>
        <Label>Your requests</Label>
        <Card>
          {!d ? <Empty>Loading…</Empty> : d.requests.length === 0 ? <Empty>No leave booked this year.</Empty> : d.requests.map((r, i) => (
            <View key={r.id} style={{ gap: 4 }}>
              {i > 0 && <Divider />}
              <T bold>{KIND[r.kind] ?? "Leave"} · {when(r)}</T>
              <T small muted>{r.days} day{r.days === 1 ? "" : "s"}{r.decidedBy?.name ? ` · ${r.status === "declined" ? "declined" : "approved"} by ${r.decidedBy.name}` : ""}</T>
              {r.note && <T small>“{r.note}”</T>}
              {r.decisionNote && <T small>Answer: {r.decisionNote}</T>}
              <Chip tone={STATUS[r.status]?.[1] ?? "plain"}>{STATUS[r.status]?.[0] ?? r.status}</Chip>
              {(r.status === "pending" || r.status === "approved") && r.startDate >= today && <Button kind="secondary" label="Cancel it" onPress={() => cancel(r)} busy={busy === `c${r.id}`} />}
            </View>
          ))}
        </Card>
      </Body>
    </>
  );
}
