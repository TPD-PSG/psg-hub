import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Empty, ErrorText, Field, H2, Label, Segments, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMe, useSaved } from "@/lib/session";
import { q, spaceOf, type SafetyView } from "@/lib/tws";
import { theme } from "@/lib/theme";
import { day } from "@/lib/crew";

// A machine's pre-use check (stage 8): tick each line Pass or Fail. Any fail takes the machine out of use
// and tells the workshop staff; a pass puts it back if a failed check took it out. Workshop staff also set
// the check up here (?setup=1): the lines and how often. Needs a signal.
export default function Check() {
  const { id, setup } = useLocalSearchParams<{ id: string; setup?: string }>();
  const me = useMe();
  const slug = spaceOf(me);
  const s = useSaved<SafetyView>("tws-safety", `/api/staff-app/tws/safety${q(slug)}`);
  const row = s.data?.checks.find((r) => String(r.id) === id);
  const setupRow = s.data?.setup.find((m) => String(m.id) === id);
  const [failed, setFailed] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ lines: string; every: "day" | "week" | "none" } | null>(null);

  if (setup && s.data?.me.staff) {
    if (!setupRow) return (<><BackHeader title="Pre-use check" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);
    const d = draft ?? { lines: setupRow.lines.join("\n"), every: (setupRow.every as "day" | "week" | null) ?? "none" };
    const save = async () => {
      setBusy(true); setError(null);
      try {
        await api(`/api/staff-app/tws/machines/${id}`, { method: "PUT", json: { space: slug, every: d.every === "none" ? null : d.every, lines: d.lines.split("\n") } });
        await s.refresh(); router.back();
      } catch (e) { setError(errorText(e)); }
      setBusy(false);
    };
    return (
      <>
        <BackHeader title="Set up the check" />
        <Body>
          <Card><H2>{setupRow.name}</H2><T small muted>Anyone inducted on it does this check on the phone before using it.</T></Card>
          <Label>How often</Label>
          <Segments value={d.every} onChange={(v) => setDraft({ ...d, every: v })} options={[{ value: "day", label: "Every day used" }, { value: "week", label: "Every week" }, { value: "none", label: "No check" }]} />
          {d.every !== "none" && (
            <Card><Field label="What to check, one per line" hint="Up to 12, e.g. Guard in place and working" multiline value={d.lines} onChangeText={(t) => setDraft({ ...d, lines: t })} /></Card>
          )}
          {error && <ErrorText>{error}</ErrorText>}
          <Button label="Save" busy={busy} onPress={save} />
        </Body>
      </>
    );
  }

  if (!row) return (<><BackHeader title="Pre-use check" /><Body><Card><Empty>{s.data ? "This machine has no pre-use check." : "Loading…"}</Empty></Card></Body></>);
  const c = row.check!;
  const send = async (passed: boolean) => {
    setBusy(true); setError(null);
    try {
      const r = await api<{ outOfUse: boolean }>(`/api/staff-app/tws/machines/${row.id}`, { json: { space: slug, passed, failed: passed ? [] : failed, notes } });
      await s.refresh();
      setDone(passed ? (r.outOfUse ? "Passed. It's still out of use for another reason: ask the workshop manager." : "Passed. Thanks, it's good to use.") : "Recorded. It's out of use now and the workshop staff have been told.");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  if (done) return (<><BackHeader title="Pre-use check" /><Body><Card><H2>{row.name}</H2><T>{done}</T></Card><Button kind="secondary" label="Back" onPress={() => router.back()} /></Body></>);

  return (
    <>
      <BackHeader title="Pre-use check" />
      <Body>
        <Card>
          <H2>{row.name}</H2>
          <T small muted>{[row.location, c.every === "day" ? "Every day it's used" : "Every week", c.last ? `last ${day(c.last.at)} by ${c.last.by}${c.last.passed ? "" : " (failed)"}` : "never done"].filter(Boolean).join(" · ")}</T>
          {row.outOfUse && <Chip tone="danger">{`Out of use: ${row.outOfUse}`}</Chip>}
        </Card>
        {!row.canCheck ? <Card><Empty>You need to be inducted on this machine before you check it or use it.{row.trainers.length ? ` Trainers: ${row.trainers.join(", ")}.` : ""}</Empty></Card> : (
          <>
            <Label>Tap anything that fails</Label>
            <Card>
              {c.lines.map((l) => {
                const bad = failed.includes(l);
                return (
                  <Pressable key={l} onPress={() => setFailed(bad ? failed.filter((x) => x !== l) : [...failed, l])} accessibilityRole="checkbox" accessibilityState={{ checked: !bad }}
                    style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8 }}>
                    <Feather name={bad ? "x-circle" : "check-circle"} size={22} color={bad ? theme.danger : theme.primary} />
                    <View style={{ flex: 1 }}><T bold={bad}>{l}</T></View>
                    <T small muted>{bad ? "Fail" : "Pass"}</T>
                  </Pressable>
                );
              })}
            </Card>
            <Card><Field label={failed.length ? "What's wrong" : "Notes (optional)"} multiline value={notes} onChangeText={setNotes} /></Card>
            {error && <ErrorText>{error}</ErrorText>}
            {failed.length === 0
              ? <Button icon="check" label="All passed" busy={busy} onPress={() => send(true)} />
              : <Button kind="danger" icon="x" label="Failed: take it out of use" busy={busy} onPress={() => send(false)} />}
          </>
        )}
      </Body>
    </>
  );
}
