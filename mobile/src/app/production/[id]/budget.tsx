import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, H2, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayLabel } from "@/lib/format";
import { budgetTone, phaseLabel, poLabel, pounds, showKey, type BudgetLineView, type ShowBudget } from "@/lib/pmShows";

// A show's budget by department (stage 6): each line's net cost against its allocation (the Budget tab's
// measure), tap a line for its spend, Add spend or Raise a PO. The show's POs and where they've got to below.
function Line({ id, l, open, onToggle }: { id: string; l: BudgetLineView; open: boolean; onToggle: () => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{l.description}</T>
          <T small muted>{pounds(l.net)} of {pounds(l.allocation)}{l.nominalCode ? ` · ${l.nominalCode}` : ""}</T>
        </View>
        <Chip tone={budgetTone(l)}>{l.words}</Chip>
      </Pressable>
      {open && (
        <View style={{ gap: 6 }}>
          {l.spend.length === 0 ? <T small muted>No spend on this line yet.</T> : l.spend.map((x) => (
            <View key={x.id} style={{ gap: 1 }}>
              <T small>{x.description}{x.psg ? " (PSG expense)" : ""}</T>
              <T small muted>{[pounds(x.net) + " net", x.gross ? `${pounds(x.gross)} gross` : null, x.supplier, x.poNumber ? poLabel(x.poNumber) : null, phaseLabel(x.phase)].filter(Boolean).join(" · ")}</T>
            </View>
          ))}
          {l.haulage > 0 && <T small muted>Plus {l.haulage} haulage movement{l.haulage === 1 ? "" : "s"} (shown on the website).</T>}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}><Button kind="secondary" icon="plus" label="Add spend" onPress={() => router.push(`/production/${id}/spend?line=${l.id}`)} /></View>
            <View style={{ flex: 1 }}><Button kind="secondary" icon="file-plus" label="Raise a PO" onPress={() => router.push(`/production/${id}/po?line=${l.id}`)} /></View>
          </View>
        </View>
      )}
    </View>
  );
}

export default function Budget() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowBudget>(showKey(id, "budget"), `/api/staff-app/shows/${id}/budget`);
  const [open, setOpen] = useState<number | null>(null);
  const again = s.refresh;
  useFocusEffect(useCallback(() => { again(); }, [again])); // back from Add spend or a PO
  const d = s.data;
  return (
    <>
      <BackHeader title="Budget" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            <Card>
              <H2>{pounds(d.totals.net)} of {pounds(d.totals.allocation)}</H2>
              <Chip tone={budgetTone(d.totals)}>{d.totals.words}</Chip>
              <T small muted>Net cost{d.totals.pct != null ? ` ${d.totals.pct}% of the allocation` : ""} · gross {pounds(d.totals.gross)}</T>
              {d.other.map((o) => <T key={o.label} small muted>{o.label}: {pounds(o.net)} net</T>)}
            </Card>
            {d.departments.length === 0 && <Card><Empty>No budget lines yet. Add them on the website.</Empty></Card>}
            {d.departments.map((dep) => (
              <View key={dep.name} style={{ gap: 8 }}>
                <Label>{`${dep.name} · ${pounds(dep.net)} of ${pounds(dep.allocation)}`}</Label>
                <Card>
                  {dep.lines.map((l, i) => (
                    <View key={l.id} style={{ gap: 8 }}>
                      {i > 0 && <Divider />}
                      <Line id={id} l={l} open={open === l.id} onToggle={() => setOpen(open === l.id ? null : l.id)} />
                    </View>
                  ))}
                </Card>
              </View>
            ))}
            {d.pos.length > 0 && (
              <>
                <Label>POs on this show</Label>
                <Card>
                  {d.pos.map((o, i) => (
                    <View key={o.id} style={{ gap: 2 }}>
                      {i > 0 && <Divider />}
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                        <T bold>{o.number} · {pounds(o.total)}</T>
                        <Chip tone={o.status === "awaiting_approval" ? "warn" : o.sentBack ? "danger" : "plain"}>{o.sentBack ? "Sent back" : o.statusLabel}</Chip>
                      </View>
                      <T small muted>{[o.supplier, o.raisedBy ? `raised by ${o.raisedBy}` : null, dayLabel(o.createdAt)].filter(Boolean).join(" · ")}</T>
                      {o.sentBack && <T small danger>Finance: {o.sentBack}</T>}
                    </View>
                  ))}
                </Card>
              </>
            )}
          </>
        )}
      </Body>
    </>
  );
}
