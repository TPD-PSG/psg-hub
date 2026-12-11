import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { staffDo } from "@/lib/staff";
import { dataUrl, day, todayIso } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { theme } from "@/lib/theme";
import { STATUS_LABEL, STATUS_TONE, addDaysIso, checkKey, formPassed, logBody, type CheckDetail, type LogForm } from "@/lib/hsChecks";

// One site check (stage 7k): what it is, when it's due, and log it here: each line passed or failed
// (with a note), notes and up to 4 photos. A fail asks what needs doing, who and by when; they're told.
// With no signal it's kept on the phone (photos too) and sent later. A failed check's open action can be
// marked done by the person it's down to or an H&S lead.
function PassFail({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  const btn = (v: boolean, label: string, icon: keyof typeof Feather.glyphMap) => {
    const on = value === v;
    const colour = v ? theme.okText : theme.danger;
    return (
      <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => onChange(v)}
        style={{ flex: 1, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderWidth: 1.5,
          borderColor: on ? colour : theme.border, backgroundColor: on ? (v ? theme.okBg : "#FDE7E5") : theme.panel }}>
        <Feather name={icon} size={18} color={on ? colour : theme.muted} />
        <T bold style={{ color: on ? colour : theme.text }}>{label}</T>
      </Pressable>
    );
  };
  return <View style={{ flexDirection: "row", gap: 8 }}>{btn(true, "Pass", "check")}{btn(false, "Fail", "x")}</View>;
}

function PersonPick({ staff, value, onChange, myId }: { staff: { id: number; name: string }[]; value: number | null; onChange: (id: number) => void; myId: number }) {
  const [q, setQ] = useState("");
  const picked = staff.find((p) => p.id === value) ?? null;
  const shown = q.trim() ? staff.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <View style={{ gap: 6 }}>
      <Field label="Who's sorting it?" placeholder={picked ? `${picked.name} (type to change)` : "Type a name"} value={q} onChangeText={setQ} autoCorrect={false} />
      {picked && !q && <T small muted>{picked.id === myId ? "It's down to you." : `${picked.name} is told.`}</T>}
      {shown.map((p) => (
        <Pressable key={p.id} onPress={() => { onChange(p.id); setQ(""); }} accessibilityRole="button" style={{ paddingVertical: 8, flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Feather name={p.id === value ? "check-circle" : "circle"} size={18} color={p.id === value ? theme.primary : theme.muted} />
          <T>{p.name}</T>
        </Pressable>
      ))}
    </View>
  );
}

export default function CheckScreen() {
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const s = useSaved<CheckDetail>(checkKey(id), `/api/hs/checks/${id}`);
  const x = s.data;
  const [logging, setLogging] = useState(false);
  const [f, setF] = useState<LogForm | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [closing, setClosing] = useState<number | null>(null);
  const [closeNote, setCloseNote] = useState("");

  if (!x) return (<><BackHeader title="Check" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const c = x.check;
  const open = x.records.find((r) => r.action && !r.action.doneAt) ?? null;

  const start = () => {
    setF({ doneOn: todayIso(), passed: null, answers: Object.fromEntries(c.items.map((i) => [i, { ok: null, note: "" }])), notes: "", actionText: "", actionOwnerId: c.ownerId, actionDue: addDaysIso(todayIso(), 7) });
    setPhotos([]); setError(null); setDone(null); setLogging(true);
  };

  const send = async () => {
    if (!f) return;
    const b = logBody(c.items, f);
    if ("error" in b) return setError(b.error);
    setBusy(true); setError(null);
    try {
      const json = { ...b.json, photos: await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }))) };
      const r = await staffDo(`/api/hs/checks/${c.id}/log`, "POST", json, `Check logged: ${c.name}`);
      const passed = formPassed(c.items, f);
      setDone(r === "saved" ? "Saved on the phone: it sends as soon as you have signal."
        : passed ? "Logged as passed." : f.actionOwnerId === x.me.id ? "Logged as failed. The action is down to you." : "Logged as failed. The person sorting it has been told.");
      setLogging(false);
      if (r === "sent") { s.refresh(); }
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const closeAction = async (recordId: number) => {
    setBusy(true); setError(null);
    try {
      const r = await staffDo(`/api/hs/checks/records/${recordId}`, "PATCH", { note: closeNote.trim() || null }, `Check action done: ${c.name}`);
      setClosing(null); setCloseNote("");
      if (r === "sent") s.refresh();
      else s.set({ ...x, records: x.records.map((rec) => (rec.id === recordId && rec.action ? { ...rec, action: { ...rec.action, doneAt: new Date().toISOString(), canClose: false } } : rec)) });
      setDone(r === "saved" ? "Saved on the phone: it sends as soon as you have signal." : "Marked done.");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  const passed = f ? formPassed(c.items, f) : null;
  const setAnswer = (item: string, v: Partial<{ ok: boolean; note: string }>) => f && setF({ ...f, answers: { ...f.answers, [item]: { ...f.answers[item], ...v } } });

  return (
    <>
      <BackHeader title="Check" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{c.name}</H2>
          <T muted>{[c.company.name, c.place].filter(Boolean).join(" · ")}</T>
          <T small muted>{[c.often, c.doneBy && `by ${c.doneBy}`, c.owner && `down to ${c.owner}`].filter(Boolean).join(" · ")}</T>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Chip tone={c.archived ? "plain" : STATUS_TONE[c.status]}>{c.archived ? "Archived" : STATUS_LABEL[c.status]}</Chip>
            {!c.archived && c.status !== "failed" && <T small>{`Next due ${day(c.due)}`}</T>}
          </View>
        </Card>

        {open?.action && (
          <Card style={{ borderColor: theme.danger, borderWidth: 1.5 }}>
            <T bold danger>{`Failed on ${day(open.doneAt)}. Don't rely on it until this is sorted:`}</T>
            <T>{open.action.text ?? ""}</T>
            <T small muted>{[open.action.owner && `Down to ${open.action.owner}`, open.action.due && `by ${day(open.action.due)}`].filter(Boolean).join(" · ")}</T>
            {open.action.canClose && (closing === open.id ? (<>
              <Field label="What was done (optional)" value={closeNote} onChangeText={setCloseNote} multiline />
              <Button label="Mark it done" icon="check" busy={busy} onPress={() => closeAction(open.id)} />
              <Button kind="secondary" label="Not yet" onPress={() => setClosing(null)} />
            </>) : <Button kind="secondary" label="It's sorted: mark it done" onPress={() => { setClosing(open.id); setCloseNote(""); setDone(null); }} />)}
          </Card>
        )}

        {done && <Card><T>{done}</T></Card>}
        {!logging && error && <ErrorText>{error}</ErrorText>}

        {!c.archived && !logging && <Button icon="clipboard" label="Log this check" onPress={start} />}

        {logging && f && (<>
          <Label>Log this check</Label>
          <Card>
            <DateField label="Done on" value={f.doneOn} onChange={(v) => setF({ ...f, doneOn: v })} />
            {c.items.length === 0 ? (<>
              <T bold>Did it pass?</T>
              <PassFail value={f.passed} onChange={(v) => setF({ ...f, passed: v })} />
            </>) : c.items.map((item, i) => (
              <View key={item} style={{ gap: 6 }}>
                {i > 0 && <Divider />}
                <T bold>{item}</T>
                <PassFail value={f.answers[item].ok} onChange={(v) => setAnswer(item, { ok: v })} />
                {f.answers[item].ok === false && <Field label="What's wrong?" value={f.answers[item].note} onChangeText={(t) => setAnswer(item, { note: t })} />}
              </View>
            ))}
            <Field label="Notes (optional)" value={f.notes} onChangeText={(t) => setF({ ...f, notes: t })} multiline />
            <Label>Photos (optional)</Label>
            {photos.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {photos.map((p, i) => (
                  <Pressable key={p.uri} accessibilityLabel="Take this photo off" onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
                    <Image source={{ uri: p.uri }} style={{ width: 72, height: 72 }} contentFit="cover" />
                  </Pressable>
                ))}
              </View>
            )}
            {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
            {photos.length < 4 && <Button kind="secondary" icon="camera" label="Add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
          </Card>

          {passed === false && (<>
            <Label>It failed: what happens now</Label>
            <Card>
              <Field label="What needs doing?" value={f.actionText} onChangeText={(t) => setF({ ...f, actionText: t })} multiline />
              <PersonPick staff={x.staff} myId={x.me.id} value={f.actionOwnerId} onChange={(v) => setF({ ...f, actionOwnerId: v })} />
              <DateField label="By when?" value={f.actionDue} onChange={(v) => setF({ ...f, actionDue: v })} />
            </Card>
          </>)}

          {error && <ErrorText>{error}</ErrorText>}
          <Button icon="send" label={passed === false ? "Log it as failed" : "Log it"} busy={busy} onPress={send} />
          <Button kind="secondary" label="Cancel" onPress={() => { setLogging(false); setError(null); }} />
        </>)}

        <Label>History</Label>
        <Card>
          {x.records.length === 0 && <Empty>{`Not done yet. First due ${day(c.firstDue)}.`}</Empty>}
          {x.records.slice(0, 10).map((r, i) => (
            <View key={r.id} style={{ gap: 2, paddingVertical: 6 }}>
              {i > 0 && <Divider />}
              <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <Chip tone={r.passed ? "ok" : "danger"}>{r.passed ? "Passed" : "Failed"}</Chip>
                <T bold>{day(r.doneAt)}</T>
                <T small muted>{`by ${r.byName}`}</T>
              </View>
              {r.answers.filter((a) => !a.ok).map((a) => <T key={a.item} small danger>{`✗ ${a.item}${a.note ? `: ${a.note}` : ""}`}</T>)}
              {r.notes && <T small>{r.notes}</T>}
              {r.photos.length > 0 && <T small muted>{`${r.photos.length} photo${r.photos.length === 1 ? "" : "s"} (in the Hub)`}</T>}
              {r.action && <T small muted>{r.action.doneAt ? `Action done ${day(r.action.doneAt)}${r.action.doneBy ? ` by ${r.action.doneBy}` : ""}` : `Action open: ${r.action.text ?? ""}`}</T>}
            </View>
          ))}
        </Card>
        <Button kind="secondary" label="Back to site checks" onPress={() => (router.canGoBack() ? router.back() : router.replace("/hs/checks"))} />
      </Body>
    </>
  );
}

