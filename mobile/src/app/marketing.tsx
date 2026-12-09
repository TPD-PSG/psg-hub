import { useState } from "react";
import { Alert, View } from "react-native";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, SavedLine, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, timeLabel } from "@/lib/format";
import { CHANNEL, type Marketing, type MkPost } from "@/lib/office";

// Marketing sign-off (stage 7): this week's posts, press releases and newsletters for the brands you approve.
// Approve a post (it's scheduled for its time) or send it back with a note for the bot; approving a press
// release sends it to the journalists straight away, so the phone asks first. Same rules as the website.
export default function MarketingScreen() {
  const s = useSaved<Marketing>("staff-marketing", "/api/staff-app/marketing");
  const [busy, setBusy] = useState<string | null>(null);
  const [back, setBack] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const d = s.data;

  const run = async (key: string, path: string, method: "POST" | "PATCH", json: Record<string, unknown>, said: string) => {
    setBusy(key); setError(null); setDone(null);
    try {
      await api(path, { method, json });
      setDone(said); setBack(null); setNote("");
      await s.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const post = (p: MkPost, approve: boolean) => run(`p${p.id}`, `/api/marketing/batches/${p.batchId}/approve`, "POST", approve ? { approve: [p.id] } : { sendBack: [p.id], note }, approve ? `"${p.title}" approved and scheduled.` : `"${p.title}" sent back to the bot.`);
  const sendPress = (id: number, headline: string) => Alert.alert("Send this press release now?", `"${headline}" goes to the journalists on the brand's list straight away.`, [
    { text: "Cancel", style: "cancel" },
    { text: "Send it", onPress: () => run(`r${id}`, `/api/marketing/press/${id}`, "PATCH", { action: "approve" }, "Press release approved: it's sending.") },
  ]);
  const nothing = d && d.can && !d.posts.length && !d.press.length && !d.newsletters.length;

  return (
    <>
      <BackHeader title="Marketing sign-off" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {done && <Card><T>{done}</T></Card>}
        {error && <ErrorText>{error}</ErrorText>}
        {!d ? <Card><Empty>Loading…</Empty></Card> : !d.can ? <Card><Empty>{"Your login doesn't have the Marketing area."}</Empty></Card> : nothing ? <Card><Empty>Nothing waiting for your sign-off.</Empty></Card> : (
          <>
            {d.posts.length > 0 && <Label>Posts this week ({d.posts.length})</Label>}
            {d.posts.map((p) => (
              <Card key={p.id}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                  <T bold style={{ flex: 1 }}>{p.title}</T>
                  {p.channel && <Chip>{CHANNEL[p.channel] ?? p.channel}</Chip>}
                </View>
                <T muted small>{[p.brand, p.show, p.scheduledAt ? `${dayLabel(p.scheduledAt)} ${timeLabel(p.scheduledAt)}` : "No time set", p.pictures ? `${p.pictures} picture${p.pictures === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</T>
                {p.caption && <T>{p.caption}</T>}
                {back === p.id ? (
                  <>
                    <Field label="What should the bot change?" value={note} onChangeText={setNote} multiline maxLength={2000} />
                    <Button label="Send back" icon="corner-up-left" onPress={() => post(p, false)} busy={busy === `p${p.id}`} disabled={!note.trim()} />
                    <Button label="Cancel" kind="secondary" onPress={() => { setBack(null); setNote(""); }} />
                  </>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <View style={{ flex: 1 }}><Button label="Approve" icon="check" onPress={() => post(p, true)} busy={busy === `p${p.id}`} disabled={!!busy} /></View>
                    <View style={{ flex: 1 }}><Button label="Send back" kind="secondary" onPress={() => { setBack(p.id); setNote(""); }} disabled={!!busy} /></View>
                  </View>
                )}
              </Card>
            ))}
            {d.press.length > 0 && (
              <>
                <Label>Press releases</Label>
                <Card>
                  {d.press.map((r, i) => (
                    <View key={r.id} style={{ gap: 6 }}>
                      {i > 0 && <Divider />}
                      <T bold>{r.headline}</T>
                      <T muted small>{[r.brand, r.embargoUntil ? `Embargoed until ${dayLabel(r.embargoUntil)} ${timeLabel(r.embargoUntil)}` : null].filter(Boolean).join(" · ")}</T>
                      <Button label="Approve and send" icon="send" kind="secondary" onPress={() => sendPress(r.id, r.headline)} busy={busy === `r${r.id}`} disabled={!!busy} />
                    </View>
                  ))}
                  <T muted small>To change the wording, open it on the website.</T>
                </Card>
              </>
            )}
            {d.newsletters.length > 0 && (
              <>
                <Label>Newsletters</Label>
                <Card>
                  {d.newsletters.map((n, i) => (
                    <View key={n.id} style={{ gap: 6 }}>
                      {i > 0 && <Divider />}
                      <T bold>{n.subject}</T>
                      <T muted small>{n.brand}</T>
                      <Button label="Approve" icon="check" kind="secondary" onPress={() => run(`n${n.id}`, `/api/marketing/newsletters/${n.id}`, "PATCH", { action: "approve" }, `"${n.subject}" approved.`)} busy={busy === `n${n.id}`} disabled={!!busy} />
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
