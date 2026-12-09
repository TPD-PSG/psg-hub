import { View } from "react-native";
import { router } from "expo-router";
import { BackHeader, Body, Card, Divider, Empty, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { day, type Stay } from "@/lib/crew";

// Your stays (stage 3): every hotel booked for you that hasn't ended, soonest first. Saved for no signal.
export default function Stays() {
  const s = useSaved<{ stays: Stay[] }>("crew-stays", "/api/crew-app/stays");
  return (
    <>
      <BackHeader title="Your stays" />
      <Body refreshing={s.loading && !!s.data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          {!s.data ? <Empty>Loading…</Empty> : s.data.stays.length === 0 ? <Empty>No hotels booked for you. When the office books one, it shows here.</Empty> : s.data.stays.map((x, i) => (
            <View key={x.id}>
              {i > 0 && <Divider />}
              <Row icon="moon" title={x.hotel} sub={`${day(x.checkIn)} to ${day(x.checkOut)} · ${x.job}`} onPress={() => router.push(`/stay/${x.id}`)} />
            </View>
          ))}
        </Card>
        <T small muted>Saved on this phone, so you can find your hotel with no signal.</T>
      </Body>
    </>
  );
}
