import { useState } from "react";
import { Linking, View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, Label, SavedLine, T } from "@/components/ui";
import { apiBase } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, timeLabel } from "@/lib/format";
import { WHERE, type Meetings } from "@/lib/office";

// Meetings (stage 7): meetings you're in from Meeting polls, once a time is fixed, with Join on Teams or Zoom;
// and polls waiting for your vote (voting opens the website). Kept on the phone, so the list works with no signal.
export default function MeetingsScreen() {
  const s = useSaved<Meetings>("staff-meetings", "/api/staff-app/meetings");
  const d = s.data;
  const [now] = useState(() => Date.now());
  const soon = (iso: string, mins: number) => { const t = new Date(iso).getTime(); return t - now < 15 * 60_000 && now < t + mins * 60_000; };

  return (
    <>
      <BackHeader title="Meetings" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : (
          <>
            {d.toVote.length > 0 && (
              <>
                <Label>Waiting for your vote</Label>
                <Card>
                  {d.toVote.map((p, i) => (
                    <View key={p.id} style={{ gap: 6 }}>
                      {i > 0 && <Divider />}
                      <T bold>{p.title}</T>
                      <T muted small>{[`From ${p.owner}`, p.show, p.closesAt ? `closes ${dayLabel(p.closesAt)}` : null].filter(Boolean).join(" · ")}</T>
                      <Button label="Vote on the website" icon="external-link" kind="secondary" onPress={() => Linking.openURL(`${apiBase()}/meeting-polls/${p.id}`)} />
                    </View>
                  ))}
                </Card>
              </>
            )}
            <Label>Coming up</Label>
            {!d.meetings.length ? <Card><Empty>No meetings fixed in the next 60 days.</Empty></Card> : d.meetings.map((m) => (
              <Card key={m.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <T bold style={{ flex: 1 }}>{m.title}</T>
                  <Chip tone={soon(m.when, m.lengthMins) ? "ok" : "plain"}>{WHERE[m.whereKind] ?? m.whereKind}</Chip>
                </View>
                <T>{dayLabel(m.when)} · {timeLabel(m.when)} · {m.lengthMins} min</T>
                <T muted small>{[m.show, `Set up by ${m.owner}`, `${m.invited} invited`].filter(Boolean).join(" · ")}</T>
                {m.whereText && <T small>{m.whereText}</T>}
                {m.videoLink ? (
                  <Button label={`Join on ${WHERE[m.whereKind] ?? "the call"}`} icon="video" kind={soon(m.when, m.lengthMins) ? "primary" : "secondary"} onPress={() => Linking.openURL(m.videoLink!)} />
                ) : (m.whereKind === "teams" || m.whereKind === "zoom") ? <T muted small>No join link yet.</T> : null}
              </Card>
            ))}
          </>
        )}
      </Body>
    </>
  );
}
