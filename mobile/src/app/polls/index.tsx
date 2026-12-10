import { useCallback } from "react";
import { View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, Label, Row, SavedLine } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayLabel } from "@/lib/format";
import { STATUS_WORD, slotLine, type PollList, type PollRow } from "@/lib/polls";

// Meeting polls (stage 7b): polls waiting for your vote, the ones you run, and the rest you're in.
// Kept on the phone, so the list works with no signal. Tap one to vote, see the answers or pick the time.
export default function Polls() {
  const s = useSaved<PollList>("staff-polls", "/api/meeting-polls");
  const { refresh } = s;
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  const d = s.data;

  const sub = (p: PollRow) => {
    const when = p.when ? `${p.whenIs === "chosen" ? "" : "Best so far: "}${slotLine(p.when, p.lengthMins)}` : p.first ? `Times from ${dayLabel(p.first)}` : null;
    return [p.mine ? null : `From ${p.owner}`, p.production?.name, when, `${p.votes} of ${p.invited} voted`].filter(Boolean).join(" · ");
  };
  const chip = (p: PollRow) => p.status === "open" && !p.iVoted && !p.mine ? <Chip tone="warn">Vote</Chip> : <Chip tone={p.status === "confirmed" ? "ok" : p.status === "cancelled" ? "danger" : "plain"}>{STATUS_WORD[p.status] ?? p.status}</Chip>;
  const list = (rows: PollRow[], empty: string) => (
    <Card>
      {rows.length === 0 ? <Empty>{empty}</Empty> : rows.map((p, i) => (
        <View key={p.id}>
          {i > 0 && <Divider />}
          <Row title={p.title} sub={sub(p)} right={chip(p)} onPress={() => router.push(`/polls/${p.id}`)} />
        </View>
      ))}
    </Card>
  );

  const polls = d?.polls ?? [];
  const toVote = polls.filter((p) => p.status === "open" && !p.mine && !p.iVoted);
  const mine = polls.filter((p) => p.mine && p.status !== "cancelled");
  const rest = polls.filter((p) => !p.mine && !toVote.includes(p) && p.status !== "cancelled");
  return (
    <>
      <BackHeader title="Meeting polls" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {d?.canCreate && <Button label="Make a poll" icon="plus" onPress={() => router.push("/polls/new")} disabled={!s.online} />}
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            {toVote.length > 0 && (<><Label>Waiting for your vote</Label>{list(toVote, "")}</>)}
            <Label>Yours</Label>
            {list(mine, "You haven't made any polls. Make one to find a time that works for everyone.")}
            <Label>You&apos;re invited</Label>
            {list(rest, "No other polls.")}
          </>
        )}
      </Body>
    </>
  );
}
