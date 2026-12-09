import { View } from "react-native";
import { router } from "expo-router";
import { BackHeader, Body, Card, Chip, Divider, Empty, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { span, type Ask } from "@/lib/crew";

// "Are you free?" (stage 3): the office asking which days you can do on a booking, before anyone's
// picked. Answering doesn't book you.
export default function FreeList() {
  const s = useSaved<{ asks: Ask[] }>("crew-asks", "/api/crew-app/availability");
  return (
    <>
      <BackHeader title="Are you free?" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          {!s.data ? <Empty>Loading…</Empty> : s.data.asks.length === 0 ? <Empty>Nothing to answer. When the office asks if you&apos;re free, it shows here.</Empty> : s.data.asks.map((a, i) => (
            <View key={a.token}>
              {i > 0 && <Divider />}
              <Row title={`${a.role} · ${a.job}`} sub={`${span(a.first, a.last)}${a.where ? ` · ${a.where}` : ""}`} right={<Chip tone={a.answered ? "ok" : "warn"}>{a.answered ? "Answered" : "To answer"}</Chip>} onPress={() => router.push(`/free/${a.token}`)} />
            </View>
          ))}
        </Card>
        <T small muted>Saying you&apos;re free doesn&apos;t book you: the office will offer you the work if they need you.</T>
      </Body>
    </>
  );
}
