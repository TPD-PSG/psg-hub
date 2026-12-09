import { router } from "expo-router";
import { View } from "react-native";
import { BackHeader, Body, Card, Chip, Divider, Empty, Label, Row, SavedLine } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { dayRange } from "@/lib/format";
import type { HireRow, Rentals } from "@/lib/office";

// Scan a hire (stage 7): hires to prep (going out in the next 14 days, or late) and hires out to check in,
// for each rentals space you can open. Pick one to scan its kit with the camera.
const sub = (h: HireRow) => [h.client, h.outDate && h.returnDate ? dayRange(h.outDate, h.returnDate) : h.outDate].filter(Boolean).join(" · ");

export default function ScanList() {
  const s = useSaved<Rentals>("staff-rentals", "/api/staff-app/rentals");
  const d = s.data;
  return (
    <>
      <BackHeader title="Scan a hire" />
      <Body refreshing={s.loading && !!d} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {!d ? <Card><Empty>Loading…</Empty></Card> : !d.spaces.length ? <Card><Empty>{"You can't open a rentals space."}</Empty></Card> : d.spaces.map((sp) => {
          const prep = sp.hires.filter((h) => h.status === "confirmed"), out = sp.hires.filter((h) => h.status === "out");
          return (
            <View key={sp.slug} style={{ gap: 8 }}>
              {[{ title: `${sp.name}: to go out`, rows: prep, none: "Nothing going out in the next 14 days." }, { title: `${sp.name}: out now`, rows: out, none: "Nothing out." }].map((g) => (
                <View key={g.title} style={{ gap: 8 }}>
                  <Label>{g.title}</Label>
                  <Card>
                    {!g.rows.length ? <Empty>{g.none}</Empty> : g.rows.map((h, i) => (
                      <View key={h.id}>
                        {i > 0 && <Divider />}
                        <Row icon="package" title={`${h.number} · ${h.title}`} sub={sub(h)} onPress={() => router.push(`/scan/${h.id}`)}
                          right={h.status === "out" ? <Chip>{`${h.outNow} out`}</Chip> : h.toScan ? <Chip tone="warn">{`${h.toScan} to scan`}</Chip> : <Chip tone="ok">Ready</Chip>} />
                      </View>
                    ))}
                  </Card>
                </View>
              ))}
            </View>
          );
        })}
      </Body>
    </>
  );
}
