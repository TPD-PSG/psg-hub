import { router, type Href } from "expo-router";
import { Card, Empty, Label, Row, SavedLine } from "./ui";
import { useSaved } from "@/lib/session";
import type { StaffToday as Data } from "@/lib/staff";
import type { Feather } from "@expo/vector-icons";

// Today for PMs and the office (stage 5): what's waiting on you, today's crew on your bookings, and
// your tasks due today or late. Saved for no signal.
const ICON: Record<string, keyof typeof Feather.glyphMap> = {
  times: "clock", answers: "message-circle", places: "user-plus", invoices: "file-text", pos: "shopping-cart",
  crewExpenses: "credit-card", expenses: "credit-card", leave: "sun", recruitment: "briefcase", costers: "users", hs: "shield", tasks: "check-square", signoff: "check-circle",
};

export function StaffToday() {
  const s = useSaved<Data>("staff-today", "/api/staff-app/today");
  const d = s.data;
  return (
    <>
      <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
      <Label>What needs you</Label>
      <Card>
        {!d ? <Empty>Loading…</Empty> : d.needs.length === 0 ? <Empty>Nothing waiting on you. Things to approve, crew answers and times to confirm show here.</Empty> : d.needs.map((n) => (
          <Row key={n.kind} icon={ICON[n.kind] ?? "circle"} title={n.title} sub={n.sub} onPress={() => router.push(n.to as Href)} />
        ))}
      </Card>
      {(d?.todayCrew.length ?? 0) > 0 && (
        <>
          <Label>Today&apos;s crew</Label>
          <Card>
            {d!.todayCrew.map((c) => (
              <Row key={c.planId} icon="users" title={c.name}
                sub={`${c.people} on today · ${c.clockedIn} clocked in${c.clockedOut ? ` · ${c.clockedOut} finished` : ""}`}
                onPress={() => router.push(`/booking/${c.planId}`)} />
            ))}
          </Card>
        </>
      )}
      {(d?.tasksToday.length ?? 0) > 0 && (
        <>
          <Label>Your tasks</Label>
          <Card>
            {d!.tasksToday.map((t) => (
              <Row key={t.id} icon="check-square" title={t.title} sub={[t.dueWords, t.show].filter(Boolean).join(" · ")} onPress={() => router.push("/tasks")} />
            ))}
          </Card>
        </>
      )}
    </>
  );
}
