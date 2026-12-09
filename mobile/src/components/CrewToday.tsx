import { View } from "react-native";
import { router } from "expo-router";
import { Button, Card, Chip, Divider, H2, Label, Row, SavedLine, T } from "./ui";
import { useSaved } from "@/lib/session";
import { day, span, todayIso, type Ask, type ShiftList, type Stay } from "@/lib/crew";
import type { ShowItem } from "@/lib/show";

// Today for crew and freelancers (stage 3): your next shift (open it to clock in), anything waiting
// for your answer, "Are you free?", where you're staying, times to check. All saved for no signal.
export function CrewToday() {
  const shifts = useSaved<ShiftList>("crew-shifts", "/api/crew-app/shifts");
  const asks = useSaved<{ asks: Ask[] }>("crew-asks", "/api/crew-app/availability");
  const stays = useSaved<{ stays: Stay[] }>("crew-stays", "/api/crew-app/stays");
  const times = useSaved<{ toCheck: unknown[] }>("crew-times", "/api/crew-app/times");
  const shows = useSaved<{ shows: ShowItem[] }>("crew-shows", "/api/crew-app/shows");
  const today = todayIso();
  const list = shifts.data?.shifts.filter((x) => !x.cancelled) ?? [];
  const waiting = list.filter((x) => x.canAnswer);
  const next = list.find((x) => x.first && x.last && x.last >= today);
  const onNow = next && next.first! <= today;
  const openAsks = asks.data?.asks.filter((a) => !a.answered).length ?? 0;
  const stay = stays.data?.stays.find((x) => x.checkIn <= today && x.checkOut > today) ?? stays.data?.stays[0];
  const tonight = stay && stay.checkIn <= today && stay.checkOut > today;
  const toCheck = times.data?.toCheck.length ?? 0;

  return (
    <>
      <SavedLine online={shifts.online} savedAt={shifts.savedAt} error={shifts.error} />
      <Label>{onNow ? "On today" : "Your next shift"}</Label>
      {next ? (
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flex: 1 }}><H2>{next.role}</H2><T muted>{next.job}</T></View>
            <Chip tone={next.canAnswer || next.status === "pencil" ? "warn" : "ok"}>{next.canAnswer ? "Needs your answer" : next.statusLabel}</Chip>
          </View>
          <T bold>{span(next.first, next.last)}{next.where ? <T muted> · {next.where}</T> : null}</T>
          {(onNow ? next.days.filter((d) => d.includes(day(today))) : next.days.slice(0, 1)).map((d) => <T key={d} small muted>{d}</T>)}
          <Button label={next.canAnswer ? "Open: accept or say no" : onNow ? "Open: clock in" : "Open the shift"} icon={onNow && !next.canAnswer ? "log-in" : "arrow-right"} onPress={() => router.push(`/shift/${next.id}`)} />
        </Card>
      ) : (
        <Card><T muted>{shifts.data ? "Nothing booked yet. When we offer you work it shows in Shifts, and you get a notification." : "Loading your shifts…"}</T></Card>
      )}

      {(waiting.length > 0 || openAsks > 0 || toCheck > 0) && (
        <>
          <Label>Needs you</Label>
          <Card>
            {waiting.length > 0 && <Row icon="inbox" title={`${waiting.length} shift${waiting.length === 1 ? "" : "s"} waiting for your answer`} sub={[...new Set(waiting.map((x) => x.job))].slice(0, 2).join(", ")} onPress={() => router.push("/shifts")} />}
            {waiting.length > 0 && (openAsks > 0 || toCheck > 0) && <Divider />}
            {openAsks > 0 && <Row icon="help-circle" title="Are you free?" sub={`${openAsks} to answer: tick the days you can do`} onPress={() => router.push("/free")} />}
            {openAsks > 0 && toCheck > 0 && <Divider />}
            {toCheck > 0 && <Row icon="clock" title="Check your times" sub={`${toCheck} day${toCheck === 1 ? "" : "s"} to say the times are right`} onPress={() => router.push("/times")} />}
          </Card>
        </>
      )}

      {(shows.data?.shows.length ?? 0) > 0 && (
        <>
          <Label>Your shows</Label>
          <Card>
            {shows.data!.shows.map((x, i) => (
              <View key={x.id}>
                {i > 0 && <Divider />}
                <Row icon="film" title={x.name} sub={x.toDo ? x.where : [x.where, "All done"].filter(Boolean).join(" · ")}
                  right={x.toDo ? <Chip tone="warn">{String(x.toDo)}</Chip> : undefined} onPress={() => router.push(`/show/${x.id}`)} />
              </View>
            ))}
          </Card>
        </>
      )}

      {stay && (
        <>
          <Label>{tonight ? "Where you're staying tonight" : "Your next stay"}</Label>
          <Card>
            <Row icon="moon" title={stay.hotel} sub={`${day(stay.checkIn)} to ${day(stay.checkOut)}${stay.ref ? ` · ref ${stay.ref}` : ""}`} onPress={() => router.push(`/stay/${stay.id}`)} />
            {(stays.data?.stays.length ?? 0) > 1 && (<><Divider /><Row title="All your stays" onPress={() => router.push("/stay")} /></>)}
          </Card>
        </>
      )}
    </>
  );
}
