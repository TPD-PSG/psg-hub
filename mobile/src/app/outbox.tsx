import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { BackHeader, Body, Button, Card, Divider, Empty, T } from "@/components/ui";
import { discard, flushOutbox, onOutboxChange, readOutbox, type OutboxItem } from "@/lib/outbox";
import { timeLabel, dayLabel } from "@/lib/format";

/** What's saved on this phone waiting to send, and anything the Hub didn't accept. */
export default function Outbox() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  useEffect(() => { readOutbox().then(setItems); return onOutboxChange(setItems); }, []);
  const drop = (i: OutboxItem) => Alert.alert("Throw this away?", `${i.label} won't be sent to the Hub.`, [
    { text: "Keep it", style: "cancel" },
    { text: "Throw away", style: "destructive", onPress: () => { discard(i.id); } },
  ]);
  return (
    <>
      <BackHeader title="Waiting to send" />
      <Body>
        <Card>
          {items.length === 0 ? <Empty>Nothing waiting. Everything has gone to the Hub.</Empty> : items.map((i, n) => (
            <View key={i.id} style={{ gap: 6 }}>
              {n > 0 && <Divider />}
              <T bold>{i.label}</T>
              <T small muted>Saved {dayLabel(i.createdAt)} {timeLabel(i.createdAt)}</T>
              {i.error ? <T small danger>Not accepted: {i.error}</T> : <T small muted>Sends when you&apos;re back online.</T>}
              <Button kind="secondary" label="Throw away" onPress={() => drop(i)} />
            </View>
          ))}
        </Card>
        {items.some((i) => !i.error) && <Button label="Try sending now" onPress={() => { flushOutbox(); }} />}
      </Body>
    </>
  );
}
