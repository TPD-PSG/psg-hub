import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Label, SavedLine, T } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso } from "@/lib/format";
import { theme } from "@/lib/theme";
import { staffDo, type StaffTask } from "@/lib/staff";

// My tasks (stage 5): tasks given to you across shows, late and due first; tick one done (a task that
// needs sign-off goes to its sign-off person), and tasks waiting for your sign-off. Works with no signal.
type Data = { today: string; mine: StaffTask[]; signoff: StaffTask[] };

export default function Tasks() {
  const s = useSaved<Data>("staff-tasks", "/api/staff-app/tasks");
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (t: StaffTask, what: "done" | "signoff", label: string) => {
    setBusy(t.id); setError(null);
    try {
      await staffDo("/api/staff-app/tasks", "POST", { taskId: t.id, do: what }, label);
      if (s.data) s.set({ ...s.data, mine: what === "done" ? s.data.mine.map((x) => (x.id === t.id ? { ...x, status: x.needsSignoff ? "awaiting_signoff" : "done" } : x)) : s.data.mine, signoff: what === "signoff" ? s.data.signoff.filter((x) => x.id !== t.id) : s.data.signoff });
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const d = s.data;
  const open = d?.mine.filter((x) => x.status !== "done") ?? [];
  const line = (t: StaffTask) => [t.due ? `Due ${dayLabel(fromIso(t.due))}` : null, t.show, t.priority === "high" ? "High priority" : null].filter(Boolean).join(" · ");
  return (
    <>
      <BackHeader title="My tasks" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <ErrorText>{error}</ErrorText>
        {(d?.signoff.length ?? 0) > 0 && (
          <>
            <Label>Waiting for your sign-off</Label>
            <Card>
              {d!.signoff.map((t, i) => (
                <View key={t.id} style={{ gap: 6 }}>
                  {i > 0 && <Divider />}
                  <T bold>{t.title}</T>
                  <T small muted>{[t.who ? `Done by ${t.who}` : null, line(t)].filter(Boolean).join(" · ")}</T>
                  <Button label="Sign it off" icon="check-circle" onPress={() => act(t, "signoff", `Sign off: ${t.title}`)} busy={busy === t.id} />
                </View>
              ))}
            </Card>
          </>
        )}
        <Label>Yours to do</Label>
        <Card>
          {!d ? <Empty>Loading…</Empty> : open.length === 0 ? <Empty>No tasks to do. Tasks given to you in the Hub show here.</Empty> : open.map((t, i) => {
            const ticked = t.status === "awaiting_signoff";
            return (
              <View key={t.id}>
                {i > 0 && <Divider />}
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ticked }} disabled={ticked || busy === t.id}
                  onPress={() => act(t, "done", `Done: ${t.title}`)} style={({ pressed }) => ({ flexDirection: "row", gap: 12, paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
                  <Feather name={ticked ? "check-square" : "square"} size={24} color={theme.primary} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <T bold>{t.title}</T>
                    {t.description && <T small muted>{t.description}</T>}
                    <T small muted>{line(t) || "No due date"}</T>
                    {t.dueWords === "Late" && !ticked && <Chip tone="danger">Late</Chip>}
                    {ticked && <Chip tone="warn">Waiting for sign-off</Chip>}
                  </View>
                </Pressable>
              </View>
            );
          })}
        </Card>
      </Body>
    </>
  );
}
