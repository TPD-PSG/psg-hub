import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, SavedLine, Segments, T, Toggle } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { dayLabel, fromIso } from "@/lib/format";
import { theme } from "@/lib/theme";
import { peopleKey, type Candidate, type Candidates, type People } from "@/lib/staff";

// Fill a role on a crew booking (stage 5): who does the role, best first (free, tickets in date, rated),
// with what they're busy on and what they said when asked. Ask several if they're free on the role's days,
// or pick someone for all its days. The Hub warns about clashes and safe working; pick anyway if you mean to.
type Mode = "pick" | "ask";
const d = (iso: string) => dayLabel(fromIso(iso));

function summary(c: Candidate) {
  const bits: { text: string; tone: "ok" | "warn" | "danger" | "plain" }[] = [];
  if (c.picked) bits.push({ text: "Picked", tone: "ok" });
  if (c.avail) {
    const a = c.avail;
    bits.push(a.free == null ? { text: "Asked: no answer yet", tone: "plain" } : a.free.length === 0 ? { text: "Said they're not free", tone: "danger" } : a.free.length === a.asked.length ? { text: "Said they're free", tone: "ok" } : { text: `Free ${a.free.map(d).join(", ")}`, tone: "warn" });
  }
  if (c.cantWork.length) bits.push({ text: `Can't work ${c.cantWork.map(d).join(", ")}`, tone: "danger" });
  if (c.busy.length) bits.push({ text: `Busy: ${[...new Set(c.busy.map((b) => b.label))].join(", ")}`, tone: "warn" });
  if (c.free && !c.avail && !c.picked) bits.push({ text: "Free", tone: "ok" });
  if (c.expired.length) bits.push({ text: `Out of date: ${c.expired.join(", ")}`, tone: "warn" });
  if (c.skill && !c.skill.ok) bits.push({ text: "Below the role's skill level", tone: "danger" });
  return bits;
}

export default function FillRole() {
  const { id, roleId } = useLocalSearchParams<{ id: string; roleId: string }>();
  const s = useSaved<Candidates>(`staff-cands-${id}-${roleId}`, `/api/crew/plans/${id}/candidates?roleId=${encodeURIComponent(roleId)}`);
  const k = useSaved<People>(peopleKey(id), null);
  const [mode, setMode] = useState<Mode>("pick");
  const [q, setQ] = useState("");
  const [everyone, setEveryone] = useState(false);
  const [ask, setAsk] = useState<Set<number>>(new Set());
  const [note, setNote] = useState("");
  const [warn, setWarn] = useState<{ c: Candidate; text: string; skill: boolean; canOverride: boolean; reason: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const list = useMemo(() => {
    const all = s.data?.people ?? [];
    const term = q.trim().toLowerCase();
    return all.filter((c) => (term ? c.name.toLowerCase().includes(term) : everyone || c.doesRole || c.picked || !!c.avail)).slice(0, 150);
  }, [s.data, q, everyone]);

  const pick = async (c: Candidate, anyway?: { reason: string; skill: boolean }) => {
    setBusy(`p${c.id}`); setError(null); setDone(null);
    try {
      const json: Record<string, unknown> = { roleId, ...(c.kind === "crew" ? { crewId: c.id } : { userId: c.id }) };
      if (anyway) Object.assign(json, { confirmClash: true, reason: anyway.reason || undefined, ...(anyway.skill ? { overrideSkill: true } : {}) });
      const r = await api<People>(`/api/crew/plans/${id}/people`, { json });
      if (k.data) k.set({ ...k.data, picks: r.picks, places: r.places, pos: r.pos });
      setWarn(null);
      setDone(`${c.name} is picked. Send it to them from the booking when you're ready.`);
      s.refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && (e.body.clash || e.body.skillBlock)) setWarn({ c, text: e.message, skill: !!e.body.skillBlock, canOverride: !!e.body.canOverride || !!e.body.clash, reason: "" });
      else setError(errorText(e));
    }
    setBusy(null);
  };

  const askNow = async () => {
    setBusy("ask"); setError(null); setDone(null);
    try {
      const r = await api<{ asked: { name: string }[] }>(`/api/crew/plans/${id}/availability`, { json: { roleId, crewIds: [...ask], note: note.trim() || undefined } });
      setDone(`Asked ${r.asked.map((a) => a.name).join(", ")} if they're free. Their answers show here and you're told.`);
      setAsk(new Set()); setNote("");
      s.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };

  const data = s.data;
  return (
    <>
      <BackHeader title={data ? `Fill: ${data.role}` : "Fill a role"} />
      <Body refreshing={s.loading && !!data} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {data && (
          <Card>
            <H2>{data.role}</H2>
            <T muted>{data.days.length ? data.days.map(d).join(", ") : "No dated days"}</T>
            {data.needs && <T small muted>Needs {data.needs.skill} at level {data.needs.min} or above</T>}
          </Card>
        )}
        <Segments value={mode} onChange={(m) => { setMode(m); setError(null); setDone(null); setWarn(null); }} options={[{ value: "pick", label: "Pick" }, { value: "ask", label: "Ask if free" }]} />
        <T small muted>{mode === "pick" ? "Tap someone to pick them for all the role's days." : "Tick people from the crew directory, then ask them all at once. They answer from their link or the app."}</T>
        <ErrorText>{error}</ErrorText>
        {done && <Card><T>{done}</T></Card>}
        {warn && (
          <Card>
            <T bold>{warn.c.name}</T>
            <T danger>{warn.text}</T>
            {warn.canOverride ? (
              <>
                <Field label={warn.skill ? "Why book them anyway?" : "Reason (optional)"} value={warn.reason} onChangeText={(t) => setWarn({ ...warn, reason: t })} maxLength={300} />
                <Button kind="danger" label="Pick anyway" onPress={() => pick(warn.c, { reason: warn.reason.trim(), skill: warn.skill })} disabled={warn.skill && !warn.reason.trim()} busy={busy === `p${warn.c.id}`} />
              </>
            ) : null}
            <Button kind="secondary" label="Back" onPress={() => setWarn(null)} />
          </Card>
        )}
        {mode === "ask" && ask.size > 0 && (
          <Card>
            <Field label="Note to them (optional)" value={note} onChangeText={setNote} maxLength={500} placeholder="e.g. call 08:00, get-in only" />
            <Button label={`Ask ${ask.size} ${ask.size === 1 ? "person" : "people"} if they're free`} icon="help-circle" onPress={askNow} busy={busy === "ask"} />
          </Card>
        )}
        <Field label="Search" value={q} onChangeText={setQ} placeholder="Name" autoCorrect={false} />
        {!q && <Toggle label="Show everyone" sub="Not only people who do this role" value={everyone} onChange={setEveryone} />}
        <Card>
          {!data ? <Empty>Loading…</Empty> : list.length === 0 ? <Empty>Nobody found.</Empty> : list.map((c, i) => {
            const ticked = ask.has(c.id);
            const askable = c.kind === "crew" && !c.picked;
            return (
              <View key={`${c.kind}${c.id}`} style={{ gap: 4 }}>
                {i > 0 && <Divider />}
                <Pressable accessibilityRole="button" disabled={mode === "pick" ? c.picked || !!busy : !askable}
                  onPress={() => (mode === "pick" ? pick(c) : setAsk((t) => { const n = new Set(t); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; }))}
                  style={({ pressed }) => ({ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
                  {mode === "ask" && <Feather name={ticked ? "check-square" : "square"} size={22} color={askable ? theme.primary : theme.border} />}
                  <View style={{ flex: 1, gap: 4 }}>
                    <T bold>{c.name}</T>
                    <T small muted>{[c.discipline, c.type === "freelancer" ? "Freelancer" : c.type === "staff" ? null : "Crew", c.rating?.avg ? `★ ${c.rating.avg.toFixed(1)}` : null].filter(Boolean).join(" · ")}</T>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{summary(c).map((b) => <Chip key={b.text} tone={b.tone}>{b.text}</Chip>)}</View>
                  </View>
                  {mode === "pick" && !c.picked && (busy === `p${c.id}` ? <T small muted>Picking…</T> : <Feather name="user-plus" size={20} color={theme.primary} />)}
                </Pressable>
              </View>
            );
          })}
        </Card>
      </Body>
    </>
  );
}
