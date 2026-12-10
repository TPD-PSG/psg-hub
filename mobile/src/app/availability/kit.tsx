import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { BackHeader, Body, Card, Chip, DateField, Divider, Empty, ErrorText, Field, Label, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { isoDay } from "@/lib/format";
import { addDays, dayText, daysIn, HIRE_STATUS, type KitAvailability, type KitProduct } from "@/lib/availability";
import type { Rentals } from "@/lib/office";

type Show = "all" | "short" | "busy";

// Kit availability (stage 7c): what's free in a rentals space between two dates (up to 62 days), day by day,
// and which hires hold it. Uses the same availability the hire page does. Needs a signal.
export default function KitAvailabilityScreen() {
  const spaces = useSaved<Rentals>("staff-rentals", "/api/staff-app/rentals");
  const list = spaces.data?.spaces ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const slug = picked ?? list[0]?.slug ?? null;
  const [from, setFrom] = useState(() => isoDay(new Date()));
  const [to, setTo] = useState(() => addDays(isoDay(new Date()), 13));
  const [d, setD] = useState<KitAvailability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [show, setShow] = useState<Show>("all");
  const [open, setOpen] = useState<number | null>(null);

  const tooLong = to < from ? "The end date is before the start." : daysIn(from, to) > 62 ? "Look at up to 62 days at a time." : null;

  useEffect(() => {
    if (!slug || tooLong) return;
    let live = true;
    (async () => {
      setBusy(true);
      try {
        const r = await api<KitAvailability>(`/api/spaces/${slug}/rentals/availability?from=${from}&to=${to}`);
        if (live) { setD(r); setError(null); }
      } catch (e) { if (live) setError(errorText(e)); }
      if (live) setBusy(false);
    })();
    return () => { live = false; };
  }, [slug, from, to, tooLong]);

  const cats = useMemo(() => [...new Set((d?.products ?? []).map((p) => p.category).filter((c): c is string => !!c))].sort(), [d]);
  const words = q.trim().toLowerCase();
  const rows = (d?.products ?? []).filter((p) =>
    (!words || p.name.toLowerCase().includes(words) || (p.category ?? "").toLowerCase().includes(words))
    && (!cat || p.category === cat)
    && (show === "all" || (show === "short" ? p.free <= 0 : p.held + p.pencilled > 0)));

  return (
    <>
      <BackHeader title="Kit availability" />
      <Body refreshing={spaces.loading} onRefresh={spaces.refresh}>
        {!list.length && !spaces.loading && <Card><Empty>{spaces.error ?? "You don't have a rentals space in the Hub."}</Empty></Card>}
        {list.length > 1 && <Segments value={slug ?? ""} options={list.map((x) => ({ value: x.slug, label: x.name }))} onChange={(v) => { setPicked(v); setOpen(null); }} />}
        <Card>
          <DateField label="From" value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(addDays(v, 13)); }} />
          <DateField label="To" value={to} onChange={setTo} />
          {tooLong ? <ErrorText>{tooLong}</ErrorText> : <T muted small>{`${daysIn(from, to)} days. Free means not held by a confirmed or out hire; pencils (quotes) are shown but don't take it.`}</T>}
        </Card>
        <Card>
          <Field label="Find kit" value={q} onChangeText={setQ} placeholder="Name or category" autoCorrect={false} />
          {cats.length > 1 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {[null, ...cats].map((c) => (
                <Pressable key={c ?? "all"} onPress={() => setCat(c)} accessibilityRole="button" accessibilityState={{ selected: cat === c }}>
                  <Chip tone={cat === c ? "ok" : "plain"}>{c ?? "All"}</Chip>
                </Pressable>
              ))}
            </View>
          )}
          <Segments<Show> value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "busy", label: "Some booked" }, { value: "short", label: "None free" }]} />
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        {d && !tooLong && (
          <>
            <Label>{busy ? "Looking…" : `${rows.length} of ${d.products.length} items`}</Label>
            <Card>
              {!rows.length && <Empty>Nothing matches.</Empty>}
              {rows.map((p, i) => (
                <View key={p.id} style={{ gap: 6 }}>
                  {i > 0 && <Divider />}
                  <Product p={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} hires={d.hires.filter((h) => h.productIds.includes(p.id))} />
                </View>
              ))}
            </Card>
          </>
        )}
      </Body>
    </>
  );
}

function Product({ p, open, onToggle, hires }: { p: KitProduct; open: boolean; onToggle: () => void; hires: KitAvailability["hires"] }) {
  const tone = p.free <= 0 ? "danger" : p.held + p.pencilled > 0 ? "warn" : "ok";
  const busyDays = p.byDay.filter((x) => x.held + x.pencilled > 0);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.free} free of ${p.owned}`} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T bold>{p.name}</T>
          <T muted small>{[p.category, `${p.owned} owned`, p.held ? `up to ${p.held} held` : null, p.pencilled ? `up to ${p.pencilled} pencilled` : null].filter(Boolean).join(" · ")}</T>
        </View>
        <Chip tone={tone}>{p.free <= 0 ? (p.free < 0 ? `${-p.free} short` : "None free") : `${p.free} free`}</Chip>
      </Pressable>
      {open && (
        <View style={{ gap: 4, paddingLeft: 8 }}>
          <T small muted>{`The free count is the lowest on any day. ${busyDays.length ? "Days with something booked:" : "Nothing is booked on these dates."}`}</T>
          {busyDays.map((x) => (
            <T key={x.day} small>{`${dayText(x.day)}: ${x.free} free${x.held ? `, ${x.held} held` : ""}${x.pencilled ? `, ${x.pencilled} pencilled` : ""}`}</T>
          ))}
          {hires.length > 0 && <T small bold>Hires with it</T>}
          {hires.map((h) => (
            <T key={h.id} small>{`${h.number} ${h.title} · ${HIRE_STATUS[h.status] ?? h.status} · ${dayText(h.outDate)} to ${dayText(h.returnDate)}`}</T>
          ))}
        </View>
      )}
    </View>
  );
}
