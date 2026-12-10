import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { router } from "expo-router";
import { BackHeader, Body, Card, Chip, DateField, Divider, Empty, ErrorText, Label, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { isoDay } from "@/lib/format";
import { addDays, spanText, STORAGE_STATE, type StorageFree } from "@/lib/availability";

type Mode = "dates" | "rolling";
type Show = "free" | "all";

// Storage availability (stage 7c): each container, bay, racking and cage for some dates, or from a date and
// rolling on (as storage usually is): Free, Pencilled, Booked or Out of use, with the bookings on it.
export default function StorageAvailabilityScreen() {
  const [mode, setMode] = useState<Mode>("rolling");
  const [from, setFrom] = useState(() => isoDay(new Date()));
  const [to, setTo] = useState(() => addDays(isoDay(new Date()), 27));
  const [show, setShow] = useState<Show>("free");
  const [d, setD] = useState<StorageFree | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const bad = mode === "dates" && to < from ? "The end date is before the start." : null;

  useEffect(() => {
    if (bad) return;
    let live = true;
    (async () => {
      setBusy(true);
      try {
        const r = await api<StorageFree>(`/api/staff-app/storage?from=${from}${mode === "dates" ? `&to=${to}` : ""}`);
        if (live) { setD(r); setError(null); }
      } catch (e) { if (live) setError(errorText(e)); }
      if (live) setBusy(false);
    })();
    return () => { live = false; };
  }, [from, to, mode, bad]);

  const spaces = d?.spaces ?? [];
  const kinds = [...new Set(spaces.map((s) => s.kindLabel))];
  const shown = spaces.filter((s) => show === "all" || s.state === "free");

  return (
    <>
      <BackHeader title="Storage: what's free" />
      <Body>
        <Card>
          <Segments<Mode> value={mode} onChange={setMode} options={[{ value: "rolling", label: "From a date, rolling" }, { value: "dates", label: "Between dates" }]} />
          <DateField label={mode === "rolling" ? "From" : "Start"} value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(addDays(v, 27)); }} />
          {mode === "dates" && <DateField label="End" value={to} onChange={setTo} />}
          {bad ? <ErrorText>{bad}</ErrorText> : <T muted small>{mode === "rolling" ? "Free means nothing is booked or pencilled on it from that day on." : "Free means nothing is booked or pencilled on it on any of those days."}</T>}
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        {d && !bad && (
          <>
            <Card>
              <T bold>{busy ? "Looking…" : `Free ${spanText(d.from, d.to)}`}</T>
              {kinds.map((k) => {
                const of = spaces.filter((s) => s.kindLabel === k);
                return <T key={k} small>{`${k}: ${of.filter((s) => s.state === "free").length} free of ${of.length}${of.some((s) => s.state === "pencilled") ? `, ${of.filter((s) => s.state === "pencilled").length} pencilled` : ""}${of.some((s) => s.state === "out") ? `, ${of.filter((s) => s.state === "out").length} out of use` : ""}`}</T>;
              })}
              {!spaces.length && <Empty>No storage spaces in the Hub yet.</Empty>}
            </Card>
            <Segments<Show> value={show} onChange={setShow} options={[{ value: "free", label: "Free only" }, { value: "all", label: "Every space" }]} />
            {kinds.map((k) => {
              const rows = shown.filter((s) => s.kindLabel === k);
              if (!rows.length) return null;
              return (
                <View key={k} style={{ gap: 8 }}>
                  <Label>{k}</Label>
                  <Card>
                    {rows.map((s, i) => (
                      <View key={s.id} style={{ gap: 4 }}>
                        {i > 0 && <Divider />}
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <T bold style={{ flex: 1 }}>{s.code}</T>
                          <Chip tone={STORAGE_STATE[s.state].tone}>{STORAGE_STATE[s.state].label}</Chip>
                        </View>
                        {s.outOfUseReason && <T small muted>{s.outOfUseReason}</T>}
                        {s.bookings.map((b) => (
                          <Pressable key={b.id} onPress={() => router.push(`/storage/booking/${b.id}`)} accessibilityRole="link" accessibilityHint="Opens the booking">
                            <T small style={{ textDecorationLine: "underline" }}>{`${b.number} · ${b.who ?? "No client"} · ${b.statusLabel} · ${spanText(b.startDate, b.endDate)}`}</T>
                          </Pressable>
                        ))}
                      </View>
                    ))}
                  </Card>
                </View>
              );
            })}
            {show === "free" && !shown.length && spaces.length > 0 && <Card><Empty>Nothing is free then. Show every space to see what&apos;s on each.</Empty></Card>}
          </>
        )}
      </Body>
    </>
  );
}
