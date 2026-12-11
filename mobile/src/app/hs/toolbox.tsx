import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Divider, Empty, ErrorText, Field, H2, Label, SavedLine, T } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { staffDo } from "@/lib/staff";
import { day, todayIso } from "@/lib/crew";
import { theme } from "@/lib/theme";
import { TOOLBOX_KEY, readNames, type ToolboxData } from "@/lib/hsChecks";

// Record a toolbox talk (stage 7k): what it was about, where and when, the risk assessment it covered if
// any, and who was there. Staff with a Hub login are asked to sign on their phone; people without one
// are listed by name. As on the Hub's Toolbox talks page. With no signal it's kept and sent later.
export default function ToolboxScreen() {
  const me = useMe();
  const s = useSaved<ToolboxData>(TOOLBOX_KEY, "/api/hs/toolbox");
  const x = s.data;
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [f, setF] = useState({ topic: "", place: "", givenOn: todayIso(), notes: "", names: "" });
  const [raId, setRaId] = useState<number | null>(null);
  const [raFind, setRaFind] = useState("");
  const [who, setWho] = useState<number[]>([]);
  const [find, setFind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!x) return (<><BackHeader title="Toolbox talk" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  if (x.companies.length === 0) return (<><BackHeader title="Toolbox talk" /><Body><Card><Empty>Your login can&apos;t record talks for any company yet. Ask an H&amp;S lead.</Empty></Card></Body></>);

  const cid = companyId ?? x.companies[0].id;
  const company = x.companies.find((c) => c.id === cid)!;
  const myId = x.me.id;
  const people = who.includes(myId) ? who : [myId, ...who]; // the person giving it was there too
  const q = find.trim().toLowerCase();
  const matches = q ? x.staff.filter((p) => p.id !== myId && p.name.toLowerCase().includes(q)).slice(0, 8) : [];
  const rq = raFind.trim().toLowerCase();
  const ras = x.ras.filter((r) => r.company === company.code && (!rq || `${r.ref} ${r.title}`.toLowerCase().includes(rq))).slice(0, rq ? 8 : 0);
  const pickedRa = x.ras.find((r) => r.id === raId) ?? null;
  const nameOf = (id: number) => x.staff.find((p) => p.id === id)?.name ?? "Someone";
  const toggle = (id: number) => setWho(who.includes(id) ? who.filter((w) => w !== id) : [...who, id]);
  const set = (k: keyof typeof f) => (t: string) => setF({ ...f, [k]: t });

  const send = async () => {
    if (!f.topic.trim()) return setError("What was the talk about?");
    setBusy(true); setError(null);
    try {
      const json = { companyId: cid, topic: f.topic.trim(), place: f.place.trim() || null, givenOn: f.givenOn, notes: f.notes.trim() || null, raId, userIds: people, names: readNames(f.names) };
      const r = await staffDo("/api/hs/toolbox", "POST", json, `Toolbox talk: ${f.topic.trim()}`);
      const others = people.length - 1;
      setDone(r === "saved" ? "Saved on the phone: it sends as soon as you have signal."
        : `Recorded.${others > 0 ? ` ${others} ${others === 1 ? "person is" : "people are"} asked to sign on their phone.` : ""}`);
      if (r === "sent") s.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done) return (
    <>
      <BackHeader title="Toolbox talk" />
      <Body>
        <Card><H2>Toolbox talk recorded</H2><T>{done}</T></Card>
        <Button label="Record another" onPress={() => { setDone(null); setF({ topic: "", place: "", givenOn: todayIso(), notes: "", names: "" }); setWho([]); setRaId(null); }} />
        <Button kind="secondary" label="Back to My H&S" onPress={() => router.back()} />
      </Body>
    </>
  );

  const recent = x.talks.slice(0, 5);
  return (
    <>
      <BackHeader title="Toolbox talk" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Label>The talk</Label>
        <Card>
          {x.companies.length > 1 && (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {x.companies.map((c) => (
                <Pressable key={c.id} onPress={() => { setCompanyId(c.id); setRaId(null); }} accessibilityRole="radio" accessibilityState={{ selected: c.id === cid }}>
                  <Chip tone={c.id === cid ? "ok" : "plain"}>{c.name}</Chip>
                </Pressable>
              ))}
            </View>
          )}
          <Field label="What was it about?" value={f.topic} onChangeText={set("topic")} placeholder="e.g. Working at height on the get-in" />
          <Field label="Where (optional)" value={f.place} onChangeText={set("place")} />
          <DateField label="Given on" value={f.givenOn} onChange={set("givenOn")} />
          {pickedRa ? (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <T style={{ flex: 1 }}>{`Covers ${pickedRa.ref} ${pickedRa.title}`}</T>
              <Pressable onPress={() => setRaId(null)} accessibilityRole="button"><T bold style={{ color: theme.link }}>Change</T></Pressable>
            </View>
          ) : (<>
            <Field label="Risk assessment it covered (optional)" value={raFind} onChangeText={setRaFind} placeholder="Type a ref or title" autoCorrect={false} />
            {ras.map((r) => (
              <Pressable key={r.id} onPress={() => { setRaId(r.id); setRaFind(""); }} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                <T>{`${r.ref} ${r.title}`}</T>
              </Pressable>
            ))}
          </>)}
          <Field label="Notes (optional)" value={f.notes} onChangeText={set("notes")} multiline />
        </Card>

        <Label>{`Who was there (${people.length + readNames(f.names).length})`}</Label>
        <Card>
          {people.map((id) => (
            <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
              <Feather name="user-check" size={18} color={theme.primary} />
              <T style={{ flex: 1 }}>{id === myId ? `${me.name ?? "You"} (you, giving it)` : nameOf(id)}</T>
              {id !== myId && <Pressable onPress={() => toggle(id)} accessibilityRole="button" accessibilityLabel={`Take ${nameOf(id)} off`}><Feather name="x" size={18} color={theme.muted} /></Pressable>}
            </View>
          ))}
          <Divider />
          <Field label="Add staff" value={find} onChangeText={setFind} placeholder="Type a name" autoCorrect={false} />
          {matches.map((p) => (
            <Pressable key={p.id} onPress={() => { toggle(p.id); setFind(""); }} accessibilityRole="button" style={{ paddingVertical: 8, flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Feather name={who.includes(p.id) ? "check-circle" : "plus-circle"} size={18} color={theme.primary} />
              <T>{p.name}</T>
            </Pressable>
          ))}
          <Field label="People without a Hub login (one a line)" value={f.names} onChangeText={set("names")} multiline placeholder="e.g. venue crew, visitors" />
          <T small muted>Staff you add are asked to sign on their phone. People without a login are listed by name.</T>
        </Card>

        {error && <ErrorText>{error}</ErrorText>}
        <Button icon="send" label="Record the talk" busy={busy} onPress={send} />

        {recent.length > 0 && (<>
          <Label>Recent talks</Label>
          <Card>
            {recent.map((t, i) => {
              const signed = t.attendees.filter((a) => a.userId != null && a.signedAt).length, asked = t.attendees.filter((a) => a.userId != null).length;
              return (
                <View key={t.id} style={{ paddingVertical: 6 }}>
                  {i > 0 && <Divider />}
                  <T bold>{t.topic}</T>
                  <T small muted>{[t.company.code, day(t.givenOn), `by ${t.givenBy}`, `${t.attendees.length} there`, asked ? `${signed} of ${asked} signed` : null].filter(Boolean).join(" · ")}</T>
                </View>
              );
            })}
          </Card>
        </>)}
      </Body>
    </>
  );
}
