import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { TabHeader, Body, Button, Card, Divider, Empty, H2, Label, Row, SavedLine, Segments, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day, money } from "@/lib/crew";

// Earnings (stage 3): booked pay for this month or next, the next pay day (crew), expenses, check your
// times, then self-billed invoices (crew) or purchase orders to invoice against (freelancers), by job.
type Job = { pickId: number; job: string; role: string; status: string; days: string[]; dayRate: number | null; amount: number | null; payDays: string[]; done: boolean };
type Data = {
  month: string; months: string[]; crew: boolean; type: string; booked: number; dayCount: number; noRate: number; expenses: number; expenseCount: number;
  next: { payDay: string; moved: boolean; shiftsFrom: string; shiftsTo: string; amount: number; days: number } | null; jobs: Job[];
};
type Agreement = { type: string; state: string; due: string | null };
type Bill = { id: number; reference: string; payDay: string | null; company: string | null; total: number; paid: boolean };
const monthName = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const spanOf = (d: string[]) => (d.length === 1 ? day(d[0]) : `${day(d[0])} to ${day(d[d.length - 1])}`);
const ASK: Record<string, string> = {
  unsigned: "Sign the self-billing agreement so we can pay you.",
  new_wording: "The self-billing agreement has changed. Sign the new one so we can keep paying you.",
  review_due: "Your self-billing agreement is due for renewal. Sign it again to keep being paid.",
};

export default function Earnings() {
  const [month, setMonth] = useState<string | null>(null);
  const s = useSaved<Data>(`crew-earnings-${month ?? "now"}`, `/api/crew-app/earnings${month ? `?month=${month}` : ""}`);
  const times = useSaved<{ toCheck: unknown[] }>("crew-times", "/api/crew-app/times");
  const ag = useSaved<Agreement>("crew-agreement", "/api/crew-app/agreement");
  const bills = useSaved<{ bills: Bill[] }>("crew-self-bills", "/api/crew-app/self-bills");
  const d = s.data;
  const ask = ag.data?.type === "crew" ? ASK[ag.data.state] : undefined;
  const toCheck = times.data?.toCheck.length ?? 0;
  return (
    <>
      <TabHeader title="Earnings" sub={d ? (d.crew ? "Crew · paid by self-billed invoice" : "Freelancer · you invoice us") : undefined} />
      <Body refreshing={s.loading && !!d} onRefresh={() => { s.refresh(); times.refresh(); ag.refresh(); bills.refresh(); }}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading your earnings…</Empty></Card> : (
          <>
            <Segments value={d.month} onChange={setMonth} options={d.months.map((m) => ({ value: m, label: monthName(m) }))} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Card style={{ flex: 1, gap: 2 }}><T small muted>Booked in {monthName(d.month)}</T><T bold style={{ fontSize: 24, lineHeight: 30 }}>{money(d.booked)}</T><T small muted>{d.dayCount} day{d.dayCount === 1 ? "" : "s"} at your {d.crew ? "hourly" : "day"} rate</T></Card>
              <Card style={{ flex: 1, gap: 2 }}><T small muted>Expenses</T><T bold style={{ fontSize: 24, lineHeight: 30 }}>{money(d.expenses)}</T><T small muted>{d.expenseCount ? `${d.expenseCount} sent` : d.crew ? "paid with your pay" : "add to your invoice"}</T></Card>
            </View>
            {d.noRate > 0 && <T small style={{ color: "#78350f" }}>{d.noRate === 1 ? "One job has" : `${d.noRate} jobs have`} no {d.crew ? "hourly" : "day"} rate set for you yet. The office will confirm it.</T>}
            {d.crew && d.next && (
              <Card>
                <Label>Next pay day · {day(d.next.payDay)}{d.next.moved ? " (moved for the bank holiday)" : ""}</Label>
                <H2>{d.next.days ? `${money(d.next.amount)} booked` : "Nothing booked in this run"}</H2>
                <T small muted>We pay crew on the first and third Friday of each month. This run covers shifts from {day(d.next.shiftsFrom)} to {day(d.next.shiftsTo)}, once their times are confirmed.</T>
              </Card>
            )}
            {ask && (
              <Card style={{ backgroundColor: "#FFFBEB", borderColor: "#FCD34D" }}>
                <T bold>{ask}</T>
                {ag.data?.state === "review_due" && ag.data.due ? <T small>Renew by {day(ag.data.due)}.</T> : null}
                <Button label="Read and sign" onPress={() => router.push("/agreement")} />
              </Card>
            )}
            <Card>
              <Row icon="clock" title="Check your times" sub={toCheck ? `${toCheck} day${toCheck === 1 ? "" : "s"} to check` : "Times you've sent, and where they are"} onPress={() => router.push("/times")} />
              {!d.crew && (<><Divider /><Row icon="file-text" title="Purchase orders" sub="Send your invoice against a PO" onPress={() => router.push("/pos")} /></>)}
              {d.crew && ag.data?.type === "crew" && !ask && (<><Divider /><Row icon="edit-3" title="Self-billing agreement" sub={ag.data.state === "signed" ? "What you signed" : "Not ready yet: we'll tell you when it is"} onPress={() => router.push("/agreement")} /></>)}
            </Card>
            {d.crew && (bills.data?.bills.length ?? 0) > 0 && (
              <>
                <Label>Your invoices</Label>
                <Card>
                  {bills.data!.bills.map((b, i) => (
                    <View key={b.id}>
                      {i > 0 && <Divider />}
                      <Row title={`${b.reference} · ${money(b.total)}`} sub={`${b.paid ? "Paid" : "To be paid"}${b.payDay ? ` ${day(b.payDay)}` : ""}${b.company ? ` · ${b.company}` : ""}`} onPress={() => router.push(`/self-bill/${b.id}`)} />
                    </View>
                  ))}
                </Card>
              </>
            )}
            <Label>By job</Label>
            <Card>
              {d.jobs.length === 0 ? <Empty>Nothing booked in {monthName(d.month)}.</Empty> : d.jobs.map((j, i) => (
                <View key={j.pickId}>
                  {i > 0 && <Divider />}
                  <Row title={j.job} right={<T bold>{j.amount != null ? money(j.amount) : "Rate to come"}</T>}
                    sub={[`${spanOf(j.days)} · ${j.days.length} day${j.days.length === 1 ? "" : "s"} · ${j.role}`,
                      j.dayRate != null ? `${money(j.dayRate)} ${d.crew ? "an hour" : "a day"}` : "",
                      d.crew && j.payDays.length ? `pay day ${j.payDays.map(day).join(" and ")}` : "",
                      !d.crew && j.done ? "finished: send us your invoice" : ""].filter(Boolean).join(" · ")}
                    onPress={() => router.push(`/shift/${j.pickId}`)} />
                </View>
              ))}
            </Card>
            <T small muted>{d.crew ? "These are your booked hours at your hourly rate, less the unpaid break on longer shifts, with the overnight extra for hours between 23:00 and 08:00. Your self-billed invoice uses the times you actually worked, once they're confirmed. You don't need to send us an invoice."
              : "These are booked days at your day rate: a day covers up to 12 hours, 6 hours or less is a half day, and over 12 adds a half day. Invoice us against your purchase order once the job's done."}</T>
          </>
        )}
      </Body>
    </>
  );
}
