import { Alert, View } from "react-native";
import { router } from "expo-router";
import { TabHeader, Body, Button, Card, Chip, Divider, Empty, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { day, money2, type Claim, type ExpenseData } from "@/lib/crew";

// Expenses (stage 3): what you've sent and where each one is (approved, queried and why, paid). Take
// one back until it's approved. Add one with a receipt photo; it works with no signal.
const TONE: Record<string, "plain" | "ok" | "warn" | "danger"> = { submitted: "plain", approved: "ok", queried: "warn", rejected: "danger", paid: "ok" };

export default function Expenses() {
  const s = useSaved<ExpenseData>("crew-expenses", "/api/crew-app/expenses");
  const d = s.data;
  const remove = (c: Claim) => Alert.alert("Take this expense back?", `${c.kindLabel}, ${money2(c.amount)}`, [
    { text: "Keep it", style: "cancel" },
    { text: "Take it back", style: "destructive", onPress: async () => { try { s.set(await api<ExpenseData>(`/api/crew-app/expenses?id=${c.id}`, { method: "DELETE" })); } catch (e) { Alert.alert("Not taken back", errorText(e)); } } },
  ]);
  return (
    <>
      <TabHeader title="Expenses" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Button icon="plus" label="Add an expense" onPress={() => router.push("/expense-new")} disabled={!!d && d.shifts.length === 0} />
        {d && d.shifts.length === 0 && <T small muted>You can add expenses once you&apos;re booked on a job.</T>}
        <Card>
          {!d ? <Empty>Loading…</Empty> : d.claims.length === 0 ? <Empty>Nothing sent yet. Train fares, mileage and other costs for a job go here, with a photo of the receipt.</Empty> : d.claims.map((c, i) => (
            <View key={c.id} style={{ gap: 4 }}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><T bold style={{ flex: 1 }}>{c.kindLabel}: {c.description}</T><T bold>{money2(c.amount)}</T></View>
              <T small muted>{[c.job, c.date ? day(c.date) : null, c.receipt ? "receipt added" : null].filter(Boolean).join(" · ")}</T>
              <Chip tone={TONE[c.status] ?? "plain"}>{c.statusLabel}</Chip>
              {c.note ? <T small>{c.note}</T> : null}
              {c.canRemove && <Button kind="secondary" label="Take it back" onPress={() => remove(c)} />}
            </View>
          ))}
        </Card>
      </Body>
    </>
  );
}
