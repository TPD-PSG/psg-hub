import { useCallback, useState } from "react";
import { View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Row, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { spanText } from "@/lib/availability";
import { gbp, QUOTE_STATUS, type RentalsSpace } from "@/lib/quotes";
import type { Rentals } from "@/lib/office";

type Show = "quote" | "confirmed" | "all";

// Kit quotes (stage 7d) and crew quotes (?kind=crew, stage 7e): a rentals space's quotes and hires, newest
// dates first; open one to change it, copy it or send it to the client, or start a new one. Needs a signal.
export default function QuotesScreen() {
  const crew = useLocalSearchParams<{ kind?: string }>().kind === "crew";
  const spaces = useSaved<Rentals>("staff-rentals", "/api/staff-app/rentals");
  const list = spaces.data?.spaces ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const slug = picked ?? list[0]?.slug ?? null;
  const [d, setD] = useState<RentalsSpace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("quote");

  const load = useCallback(async () => {
    if (!slug) return;
    setBusy(true);
    try { setD(await api<RentalsSpace>(`/api/spaces/${slug}/rentals`)); setError(null); }
    catch (e) { setError(errorText(e)); }
    setBusy(false);
  }, [slug]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const words = q.trim().toLowerCase();
  const kit = (d?.hires ?? []).filter((h) => (h.kind === "crew") === crew);
  const rows = kit
    .filter((h) => show === "all" || (show === "quote" ? h.status === "quote" : ["confirmed", "out"].includes(h.status)))
    .filter((h) => !words || [h.number, h.title, h.clientName, h.production?.name].some((v) => (v ?? "").toLowerCase().includes(words)))
    .sort((a, b) => b.outDate.localeCompare(a.outDate));
  const count = (s: Show) => kit.filter((h) => s === "all" || (s === "quote" ? h.status === "quote" : ["confirmed", "out"].includes(h.status))).length;

  return (
    <>
      <BackHeader title={crew ? "Crew quotes" : "Kit quotes"} />
      <Body refreshing={busy && !!d} onRefresh={() => { spaces.refresh(); load(); }}>
        {!list.length && !spaces.loading && <Card><Empty>{spaces.error ?? "You don't have a rentals space in the Hub."}</Empty></Card>}
        {list.length > 1 && <Segments value={slug ?? ""} options={list.map((x) => ({ value: x.slug, label: x.name }))} onChange={(v) => { setPicked(v); setD(null); }} />}
        {slug && <Button label="New quote" icon="plus" onPress={() => router.push(`/quotes/new?space=${slug}${crew ? "&kind=crew" : ""}`)} />}
        <Card>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="Number, name, client or show" autoCorrect={false} />
          <Segments<Show> value={show} onChange={setShow} options={[{ value: "quote", label: `Quotes (${count("quote")})` }, { value: "confirmed", label: `Confirmed (${count("confirmed")})` }, { value: "all", label: "All" }]} />
        </Card>
        {error && <ErrorText>{error}</ErrorText>}
        {d && (
          <Card>
            {!rows.length && <Empty>{words ? `Nothing matching “${q.trim()}”.` : show === "quote" ? "No open quotes." : "Nothing here."}</Empty>}
            {rows.slice(0, 150).map((h, n) => (
              <View key={h.id}>
                {n > 0 && <Divider />}
                <Row title={`${h.number} · ${h.title}`}
                  sub={[h.clientName ?? "No client", spanText(h.outDate, h.returnDate), crew ? null : `${h.items} item${h.items === 1 ? "" : "s"}`, gbp(h.net)].filter(Boolean).join(" · ")}
                  right={<Chip tone={QUOTE_STATUS[h.status]?.tone ?? "plain"}>{QUOTE_STATUS[h.status]?.label ?? h.status}</Chip>}
                  onPress={() => router.push(crew ? `/crew-quotes/${h.id}` : `/quotes/${h.id}`)} />
              </View>
            ))}
            <T small muted>Open quotes and hires, and those back in the last 30 days.</T>
          </Card>
        )}
      </Body>
    </>
  );
}
