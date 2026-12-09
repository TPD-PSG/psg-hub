import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { TabHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Row, SavedLine, Segments, T } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { money2 } from "@/lib/crew";
import { dayLabel, fromIso } from "@/lib/format";
import { openHubFile, staffDo, tw, type ApproveData } from "@/lib/staff";

// Approve (stage 5): supplier invoices you're the budget owner for, POs and staff expenses (Finance),
// crew expenses (Crewing or Finance), holiday requests you decide, and worked times on your crew
// bookings. Approve, or query / send back / decline with a note. With no signal it's kept and sent later.
type Tab = "invoices" | "pos" | "expenses" | "leave" | "times";
const day = (iso: string | null) => (iso ? dayLabel(fromIso(iso)) : null);

export default function Approve() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const s = useSaved<ApproveData>("staff-approve", "/api/staff-app/approve");
  const d = s.data;
  const tabs: { value: Tab; label: string; n: number }[] = d ? [
    ...(d.can.invoices ? [{ value: "invoices" as const, label: "Invoices", n: d.invoices.length }] : []),
    ...(d.can.pos ? [{ value: "pos" as const, label: "POs", n: d.pos.length }] : []),
    ...(d.can.crewExpenses || d.can.expenses ? [{ value: "expenses" as const, label: "Expenses", n: d.crewExpenses.length + d.expenses.length }] : []),
    ...(d.can.leave ? [{ value: "leave" as const, label: "Holiday", n: d.leave.length }] : []),
    ...(d.can.times ? [{ value: "times" as const, label: "Times", n: d.times.reduce((a, x) => a + x.queried.length + x.agreed, 0) }] : []),
  ] : [];
  // A link from Today (?tab=…) opens that list; a tap on the segments wins until the next link
  const [picked, setPicked] = useState<{ from: string | undefined; tab: Tab } | null>(null);
  const tab: Tab | null = picked && picked.from === params.tab ? picked.tab : ((params.tab as Tab | undefined) ?? null);
  const setTab = (t: Tab) => setPicked({ from: params.tab, tab: t });
  const shown: Tab | null = tabs.some((x) => x.value === tab) ? tab : tabs.find((x) => x.n > 0)?.value ?? tabs[0]?.value ?? null;

  const [note, setNote] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  /** Send one decision; take it off the list here (sent now, or kept and sent later). */
  const act = async (key: string, path: string, method: "POST" | "PATCH" | "PUT", json: Record<string, unknown>, label: string, drop: (x: ApproveData) => ApproveData) => {
    setBusy(key); setError(null); setDone(null);
    try {
      const r = await staffDo(path, method, json, label);
      if (d) s.set(drop(d));
      setNote(null);
      setDone(r === "saved" ? `${label}: no signal, so it's kept on the phone and sent when you're back online.` : `${label}: done.`);
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const open = async (path: string, key: string, name: string) => { setError(null); try { await openHubFile(path, key, name); } catch (e) { setError(errorText(e)); } };

  /** Approve, plus a second action that needs a note (query, send back, decline). */
  const Decide = ({ k, yes, no, noLabel, noHint, onYes, onNo }: { k: string; yes: string; no: string; noLabel: string | null; noHint: string; onYes: () => void; onNo: (text: string) => void }) =>
    note?.key === k ? (
      <View style={{ gap: 8 }}>
        {noLabel ? <Field label={noLabel} value={note.text} onChangeText={(t) => setNote({ key: k, text: t })} multiline maxLength={500} placeholder={noHint} /> : <T small muted>{noHint}</T>}
        <Button kind="danger" label={noLabel ? no : `Yes, ${no.toLowerCase()}`} onPress={() => onNo(note.text.trim())} disabled={!!noLabel && !note.text.trim()} busy={busy === k} />
        <Button kind="secondary" label="Back" onPress={() => setNote(null)} />
      </View>
    ) : (
      <View style={{ gap: 8 }}>
        <Button label={yes} icon="check" onPress={onYes} busy={busy === k} />
        <Button kind="secondary" label={no} onPress={() => setNote({ key: k, text: "" })} />
      </View>
    );

  return (
    <>
      <TabHeader title="Approve" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : tabs.length === 0 ? <Card><Empty>Nothing for you to approve.</Empty></Card> : (
          <Segments value={shown!} onChange={(v) => { setTab(v); setNote(null); setError(null); setDone(null); }} options={tabs.map((x) => ({ value: x.value, label: x.n ? `${x.label} ${x.n}` : x.label }))} />
        )}
        <ErrorText>{error}</ErrorText>
        {done && <Card><T>{done}</T></Card>}

        {d && shown === "invoices" && (d.invoices.length === 0 ? <Card><Empty>No supplier invoices waiting for you. When one comes in for your PO, job or show, it shows here to check before Finance pays it.</Empty></Card> : d.invoices.map((x) => (
          <Card key={`i${x.id}`}>
            <H2>{x.party}{x.reference ? ` · ${x.reference}` : ""}</H2>
            <T bold>{money2(x.gross)} <T small muted>({money2(x.net)} + VAT)</T></T>
            {x.forWhat && <T muted>For {x.forWhat}</T>}
            <T small muted>{[x.dueDate ? `Due ${day(x.dueDate)}` : null, `Approver: ${x.whoApproves}`].filter(Boolean).join(" · ")}</T>
            {x.note && <T small>Note: {x.note}</T>}
            {x.file && <Button kind="secondary" icon="file" label="Open the invoice" onPress={() => open(`/api/invoice-approvals/${x.id}/file`, `inv-${x.id}`, x.file!)} />}
            <Decide k={`i${x.id}`} yes="Approve" no="Query" noLabel="What's wrong with it?" noHint="Finance sorts it out with the supplier"
              onYes={() => act(`i${x.id}`, `/api/invoice-approvals/${x.id}`, "POST", { action: "approve" }, `Approve ${x.party}'s invoice`, (a) => ({ ...a, invoices: a.invoices.filter((y) => y.id !== x.id) }))}
              onNo={(t) => act(`i${x.id}`, `/api/invoice-approvals/${x.id}`, "POST", { action: "query", note: t }, `Query ${x.party}'s invoice`, (a) => ({ ...a, invoices: a.invoices.filter((y) => y.id !== x.id) }))} />
          </Card>
        )))}

        {d && shown === "pos" && (d.pos.length === 0 ? <Card><Empty>No purchase orders waiting for Finance.</Empty></Card> : d.pos.map((x) => (
          <Card key={`p${x.id}`}>
            <H2>PO {x.number} · {money2(x.total)}</H2>
            <T>{x.supplier}</T>
            <T small muted>{[x.for, x.company, x.raisedBy ? `Raised by ${x.raisedBy}` : null, day(x.createdAt.slice(0, 10))].filter(Boolean).join(" · ")}</T>
            {x.lines.map((l, i) => <T key={i} small>{l.quantity} × {l.description} @ {money2(l.unitCost)}</T>)}
            {x.notes && <T small muted>{x.notes}</T>}
            <Decide k={`p${x.id}`} yes="Approve" no="Send back" noLabel="Why is it going back?" noHint="Whoever raised it is told"
              onYes={() => act(`p${x.id}`, `/api/purchase-orders/${x.id}`, "PATCH", { action: "approve" }, `Approve PO ${x.number}`, (a) => ({ ...a, pos: a.pos.filter((y) => y.id !== x.id) }))}
              onNo={(t) => act(`p${x.id}`, `/api/purchase-orders/${x.id}`, "PATCH", { action: "send_back", reason: t }, `Send back PO ${x.number}`, (a) => ({ ...a, pos: a.pos.filter((y) => y.id !== x.id) }))} />
          </Card>
        )))}

        {d && shown === "expenses" && (
          <>
            {d.can.crewExpenses && (d.crewExpenses.length === 0 ? <Card><Empty>No crew expenses to check.</Empty></Card> : d.crewExpenses.map((x) => (
              <Card key={`c${x.id}`}>
                <H2>{x.who} · {money2(x.amount)}</H2>
                <T>{x.description}</T>
                {x.trip && <T small muted>{x.trip}</T>}
                <T small muted>{["Crew expense", x.for, x.shift, day(x.date)].filter(Boolean).join(" · ")}</T>
                {x.receipt && <Button kind="secondary" icon="image" label="Open the receipt" onPress={() => open(`/api/crew-expenses/${x.id}/receipt`, `cx-${x.id}`, `receipt-${x.id}`)} />}
                <Decide k={`c${x.id}`} yes="Approve" no="Query" noLabel="What's wrong with it?" noHint="They see this in the crew app"
                  onYes={() => act(`c${x.id}`, `/api/crew-expenses/${x.id}`, "PATCH", { status: "approved" }, `Approve ${x.who}'s expense`, (a) => ({ ...a, crewExpenses: a.crewExpenses.filter((y) => y.id !== x.id) }))}
                  onNo={(t) => act(`c${x.id}`, `/api/crew-expenses/${x.id}`, "PATCH", { status: "queried", note: t }, `Query ${x.who}'s expense`, (a) => ({ ...a, crewExpenses: a.crewExpenses.filter((y) => y.id !== x.id) }))} />
              </Card>
            )))}
            {d.can.expenses && (d.expenses.length === 0 ? <Card><Empty>No staff expenses waiting.</Empty></Card> : d.expenses.map((x) => (
              <Card key={`e${x.id}`}>
                <H2>{x.who ?? "Staff"} · {money2(x.gross)}</H2>
                <T>{x.description}{x.supplier ? ` (${x.supplier})` : ""}</T>
                <T small muted>{["Staff expense", x.for, day(x.date), x.documents ? `${x.documents} receipt${x.documents === 1 ? "" : "s"} in the Hub` : "No receipt"].filter(Boolean).join(" · ")}</T>
                <Decide k={`e${x.id}`} yes="Approve" no="Reject" noLabel={null} noHint="Rejecting it means it won't be paid. Tell them why yourself."
                  onYes={() => act(`e${x.id}`, `/api/expenses/${x.id}`, "PUT", { status: "approved" }, `Approve ${x.who ?? "the"} expense`, (a) => ({ ...a, expenses: a.expenses.filter((y) => y.id !== x.id) }))}
                  onNo={() => act(`e${x.id}`, `/api/expenses/${x.id}`, "PUT", { status: "rejected" }, `Reject ${x.who ?? "the"} expense`, (a) => ({ ...a, expenses: a.expenses.filter((y) => y.id !== x.id) }))} />
              </Card>
            )))}
          </>
        )}

        {d && shown === "leave" && (d.leave.length === 0 ? <Card><Empty>No holiday requests waiting for you.</Empty></Card> : d.leave.map((x) => (
          <Card key={`l${x.id}`}>
            <H2>{x.who} · {x.kind}</H2>
            <T>{x.when} ({x.days} day{x.days === 1 ? "" : "s"})</T>
            {x.left != null && <T small muted>{x.left} days of holiday left this year, counting this</T>}
            {x.note && <T small>“{x.note}”</T>}
            <Decide k={`l${x.id}`} yes="Approve" no="Decline" noLabel="Why not?" noHint="They're told"
              onYes={() => act(`l${x.id}`, `/api/leave/${x.id}`, "PATCH", { action: "approve" }, `Approve ${x.who}'s ${x.kind.toLowerCase()}`, (a) => ({ ...a, leave: a.leave.filter((y) => y.id !== x.id) }))}
              onNo={(t) => act(`l${x.id}`, `/api/leave/${x.id}`, "PATCH", { action: "decline", note: t }, `Decline ${x.who}'s ${x.kind.toLowerCase()}`, (a) => ({ ...a, leave: a.leave.filter((y) => y.id !== x.id) }))} />
          </Card>
        )))}

        {d && shown === "times" && (d.times.length === 0 ? <Card><Empty>No worked times waiting on your crew bookings.</Empty></Card> : d.times.map((x) => (
          <Card key={`t${x.planId}`}>
            <Row title={x.name} sub={[x.queried.length ? `${x.queried.length} queried` : null, x.agreed ? `${x.agreed} agreed, to confirm` : null, x.toCheck ? `${x.toCheck} not sent yet` : null].filter(Boolean).join(" · ")} onPress={() => router.push(`/booking/${x.planId}/times`)} />
            {x.queried.map((q) => (
              <View key={`${q.pickId}-${q.date}`} style={{ gap: 2 }}>
                <Divider />
                <T bold>{q.name} · {day(q.date)}</T>
                <T small>{q.worked ? `Says ${tw(q.worked)}` : ""}{q.booked ? ` (booked ${tw(q.booked)})` : ""}</T>
                {q.note && <T small muted>“{q.note}”</T>}
                <Chip tone="warn">Queried</Chip>
              </View>
            ))}
          </Card>
        )))}
      </Body>
    </>
  );
}
