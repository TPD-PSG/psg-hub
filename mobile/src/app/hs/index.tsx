import { useCallback, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { BackHeader, Body, Card, Chip, Divider, Empty, ErrorText, Label, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { readCache } from "@/lib/cache";
import { errorText } from "@/lib/api";
import { staffDo } from "@/lib/staff";
import { day } from "@/lib/crew";
import { theme } from "@/lib/theme";
import { HS_KEY, KIND_LABEL, STATUS_LABEL, dmy, phoneIn, signRoute, type MyHs } from "@/lib/hs";

// My H&S (stage 7i): report something, what I still have to read and sign, my tickets, who's first aider
// and where the assembly point is on a site today, and what I've reported. Saved for no signal.
const QUICK = [["near_miss", "Near miss"], ["accident", "Accident"], ["hazard", "Hazard spotted"], ["property_damage", "Damaged equipment"]] as const;

export default function MyHsScreen() {
  const s = useSaved<MyHs>(HS_KEY, "/api/hs/me");
  const x = s.data && Array.isArray(s.data.sites) ? s.data : null; // an old saved copy from an earlier app version waits for the fresh one
  const [siteId, setSiteId] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Back from signing something: fetch again, or with no signal take the phone's copy the sign screen updated
  const { online, refresh, set } = s;
  useFocusEffect(useCallback(() => {
    if (online) refresh();
    else readCache<MyHs>(HS_KEY).then((c) => { if (c) set(c.data); }).catch(() => null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, refresh]));

  if (!x) return (<><BackHeader title="My H&S" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const site = x.sites.find((t) => t.id === (siteId ?? x.siteId)) ?? x.sites[0] ?? null;
  const toSign = x.toSign.filter((t) => t.status === "sign"), signed = x.toSign.filter((t) => t.status === "signed");

  const signTalk = async (talkId: number, key: string) => {
    setBusy(talkId); setError(null); setNote(null);
    try {
      const r = await staffDo(`/api/hs/toolbox/${talkId}/sign`, "POST", {}, "Signed a toolbox talk");
      s.set({ ...x, toSign: x.toSign.map((t) => (t.key === key ? { ...t, status: "signed" } : t)) });
      if (r === "saved") setNote("Saved: it sends when you have signal.");
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  return (
    <>
      <BackHeader title="My H&S" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Label>Report something</Label>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {QUICK.map(([k, label]) => (
            <Pressable key={k} accessibilityRole="button" onPress={() => router.push(`/hs/report?kind=${k}`)}
              style={{ width: "48.5%", backgroundColor: theme.panel, borderWidth: 1, borderColor: theme.border, paddingVertical: 18, alignItems: "center" }}>
              <T bold>{label}</T>
            </Pressable>
          ))}
        </View>
        <T small muted>Anyone hurt? Get help first: call 999 in an emergency.</T>

        <Label>Checks and talks</Label>
        <Card>
          <Row icon="clipboard" title="Site checks" sub="Log an inspection, or scan the QR label on the kit" onPress={() => router.push("/hs/checks")} />
          <Divider />
          <Row icon="users" title="Record a toolbox talk" sub="Who was there; staff sign on their phone" onPress={() => router.push("/hs/toolbox")} />
        </Card>

        <Label>{toSign.length ? `To read and sign (${toSign.length})` : "To read and sign"}</Label>
        <Card>
          {x.toSign.length === 0 && <Empty>Nothing to sign.</Empty>}
          {[...toSign, ...signed].map((t, i) => {
            const to = signRoute(t);
            return (
              <View key={t.key}>
                {i > 0 && <Divider />}
                {t.talkId && t.status === "sign" ? (
                  <Row icon="users" title={t.what} sub="You were at this talk: tap to sign"
                    right={busy === t.talkId ? <T small muted>Signing…</T> : <Chip tone="warn">Sign</Chip>}
                    onPress={() => (busy ? null : signTalk(t.talkId!, t.key))} />
                ) : (
                  <Row icon={t.key.startsWith("policy") ? "book" : t.key.startsWith("pack") ? "briefcase" : t.key.startsWith("tb") ? "users" : "shield"} title={t.what}
                    right={<Chip tone={t.status === "sign" ? "warn" : "ok"}>{t.status === "sign" ? "Read · sign" : "Signed"}</Chip>}
                    onPress={to ? () => router.push(to as never) : undefined} />
                )}
              </View>
            );
          })}
        </Card>
        {note && <T small muted>{note}</T>}
        {error && <ErrorText>{error}</ErrorText>}

        <Label>My tickets</Label>
        <Card>
          {x.tickets.length === 0 && <Empty>No tickets on the Hub yet.</Empty>}
          {x.tickets.map((t, i) => (
            <View key={t.name}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, gap: 8 }}>
                <T style={{ flexShrink: 1 }}>{t.name}</T>
                <Chip tone={t.state === "expired" ? "danger" : t.state === "expiring" ? "warn" : "ok"}>
                  {t.state === "expired" ? `Expired ${dmy(t.expiresAt)}` : t.state === "expiring" && t.expiresAt ? `Expires ${dmy(t.expiresAt)}` : "In date"}
                </Chip>
              </View>
            </View>
          ))}
        </Card>

        <Label>On site today</Label>
        <Card>
          {x.sites.length === 0 ? <Empty>No sites set up yet.</Empty> : (<>
            {x.sites.length > 1 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingBottom: 6 }}>
                {x.sites.map((t) => (
                  <Pressable key={t.id} onPress={() => setSiteId(t.id)} accessibilityRole="radio" accessibilityState={{ selected: t.id === site?.id }}>
                    <Chip tone={t.id === site?.id ? "ok" : "plain"}>{t.name}</Chip>
                  </Pressable>
                ))}
              </View>
            )}
            {x.sites.length === 1 && <T bold>{site?.name}</T>}
            {site?.lines.map((l) => {
              const tel = phoneIn(l.value);
              return (
                <View key={l.label} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <T small muted>{l.label}</T>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                    <T style={{ flexShrink: 1 }}>{l.value}</T>
                    {tel && <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${tel}`)}><T bold style={{ color: theme.link }}>Call</T></Pressable>}
                  </View>
                </View>
              );
            })}
            {site && site.lines.length === 0 && <T muted>Nothing filled in for this site yet.</T>}
          </>)}
        </Card>

        {x.reported.length > 0 && (<>
          <Label>What I&apos;ve reported</Label>
          <Card>
            {x.reported.map((r, i) => (
              <View key={r.id}>
                {i > 0 && <Divider />}
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8, gap: 8 }}>
                  <View style={{ flexShrink: 1 }}><T bold>{r.ref} · {KIND_LABEL[r.kind] ?? r.kind}</T><T small muted>{day(r.at)}</T></View>
                  <Chip tone={r.status === "closed" ? "ok" : "plain"}>{STATUS_LABEL[r.status] ?? r.status}</Chip>
                </View>
              </View>
            ))}
          </Card>
        </>)}
      </Body>
    </>
  );
}
