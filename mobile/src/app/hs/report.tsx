import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, DateField, Empty, ErrorText, Field, H2, Label, T, TimeField, Toggle } from "@/components/ui";
import { useMe, useSaved } from "@/lib/session";
import { api, errorText } from "@/lib/api";
import { dataUrl, hhmm, todayIso } from "@/lib/crew";
import { pickPhoto, type Photo } from "@/lib/photo";
import { theme } from "@/lib/theme";
import { staffDo } from "@/lib/staff";
import { HS_KEY, REPORT_KINDS, type MyHs, type RaOption, type ReportKind } from "@/lib/hs";

// Report something (stage 7i): to any company in the group, as on the Hub's My H&S › Report. Pick the
// company or site, what it was and, if you know it, the risk assessment it touches (that one is reopened
// for review). It goes to the H&S leads. With no signal it's kept (photos too) and sent later.
const TREATMENTS = [["none", "None needed"], ["first_aid", "First aid on site"], ["doctor", "Went to a GP / doctor"], ["hospital", "Went to hospital"], ["ambulance", "Ambulance called"]] as const;
const ROLES = ["Staff", "Freelancer", "Contractor", "Visitor", "Member of the public", "Other"];

function Pick<V extends string>({ value, options, onChange }: { value: V | null; options: readonly (readonly [V, string, string?])[]; onChange: (v: V) => void }) {
  return (
    <View style={{ gap: 2 }}>
      {options.map(([v, label, sub]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="radio" accessibilityState={{ selected: value === v }}
          style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 8 }}>
          <Feather name={value === v ? "check-circle" : "circle"} size={20} color={value === v ? theme.primary : theme.muted} />
          <View style={{ flex: 1 }}><T bold={value === v}>{label}</T>{sub ? <T small muted>{sub}</T> : null}</View>
        </Pressable>
      ))}
    </View>
  );
}

export default function Report() {
  const me = useMe();
  const params = useLocalSearchParams<{ kind?: string }>();
  const s = useSaved<MyHs>(HS_KEY, "/api/hs/me");
  const x = s.data && Array.isArray(s.data.sites) ? s.data : null; // an old saved copy from an earlier app version waits for the fresh one
  const first = REPORT_KINDS.find(([k]) => k === params.kind)?.[0] ?? null;
  const [kind, setKind] = useState<ReportKind | null>(first);
  const [companyId, setCompanyId] = useState<number | null>(null);
  const [ras, setRas] = useState<RaOption[]>([]);
  const [raId, setRaId] = useState<number | null>(null);
  const [raFind, setRaFind] = useState("");
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState(hhmm());
  const [venueName, setVenueName] = useState<string | null>(null);
  const [f, setF] = useState({ location: "", description: "", immediateAction: "", witnesses: "", reporterContact: "", injuredName: "", injuredEmployer: "", injuryDetails: "", bodyPart: "", offWork: false });
  const [role, setRole] = useState<string | null>(null);
  const [treatment, setTreatment] = useState<(typeof TREATMENTS)[number][0] | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => { api<{ ras: RaOption[] }>("/api/hs/ras/options").then((r) => setRas(r.ras)).catch(() => setRas([])); }, []);

  if (!x) return (<><BackHeader title="Report something" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  if (x.companies.length === 0) return (<><BackHeader title="Report something" /><Body><Card><Empty>Your login can&apos;t report to any company yet. Ask an H&amp;S lead.</Empty></Card></Body></>);

  const cid = companyId ?? x.me.companyId ?? x.companies[0].id;
  const company = x.companies.find((c) => c.id === cid)!;
  const sites = x.sites.filter((t) => t.companyId == null || t.companyId === cid);
  const q = raFind.trim().toLowerCase();
  const shown = ras.filter((r) => r.company === company.code && (!q || `${r.ref} ${r.title}`.toLowerCase().includes(q)));
  const picked = ras.find((r) => r.id === raId) ?? null;
  const hurt = kind === "accident" || kind === "ill_health";
  const set = (k: keyof typeof f) => (t: string) => setF({ ...f, [k]: t });

  const send = async () => {
    if (!kind) return setError("Pick what it was");
    if (!f.description.trim()) return setError("Say what happened");
    const occurredAt = new Date(`${date}T${time || "00:00"}:00`);
    if (Number.isNaN(occurredAt.getTime())) return setError("Check the date and time");
    setBusy(true); setError(null);
    try {
      const json = {
        kind, occurredAt: occurredAt.toISOString(), reporterName: me.name, venueName, ...f, injuredRole: role, treatment, raId,
        photos: await Promise.all(photos.map(async (p) => ({ name: p.name, dataUrl: await dataUrl(p.uri, p.type) }))),
      };
      const r = await staffDo(`/api/hs/companies/${cid}/incidents`, "POST", json, `H&S report: ${company.name}`);
      setDone(r === "saved" ? "Saved on the phone: it sends as soon as you have signal." : `Sent to the H&S leads.${raId ? " The risk assessment you picked is reopened for review." : ""}`);
      if (r === "sent") s.refresh();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (done) return (
    <>
      <BackHeader title="Report something" />
      <Body>
        <Card><H2>Thank you for reporting it</H2><T>{done}</T><T muted>If someone needs help now, call 999 first.</T></Card>
        <Button kind="secondary" label="Back to My H&S" onPress={() => router.back()} />
      </Body>
    </>
  );

  return (
    <>
      <BackHeader title="Report something" />
      <Body>
        <Card><T bold>Anyone hurt? Get help first: call 999 in an emergency.</T><T small muted>You can add more later with the H&amp;S lead.</T></Card>
        <Label>Which company or site</Label>
        <Card>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {x.companies.map((c) => (
              <Pressable key={c.id} onPress={() => { setCompanyId(c.id); setRaId(null); setVenueName(null); }} accessibilityRole="radio" accessibilityState={{ selected: c.id === cid }}>
                <Chip tone={c.id === cid ? "ok" : "plain"}>{c.name}</Chip>
              </Pressable>
            ))}
          </View>
          {sites.length > 0 && (<>
            <T small bold>Site (optional)</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {sites.map((t) => (
                <Pressable key={t.id} onPress={() => setVenueName(venueName === t.name ? null : t.name)} accessibilityRole="radio" accessibilityState={{ selected: venueName === t.name }}>
                  <Chip tone={venueName === t.name ? "ok" : "plain"}>{t.name}</Chip>
                </Pressable>
              ))}
            </View>
          </>)}
        </Card>
        <Label>What was it</Label>
        <Card><Pick value={kind} options={REPORT_KINDS} onChange={setKind} /></Card>
        <Label>When and where</Label>
        <Card>
          <DateField label="Date" value={date} onChange={setDate} />
          <TimeField label="Time" value={time} onChange={setTime} />
          <Field label="Where exactly (optional)" placeholder="e.g. the loading bay, stage left" value={f.location} onChangeText={set("location")} />
        </Card>
        <Label>What happened</Label>
        <Card>
          <Field label="What happened" multiline value={f.description} onChangeText={set("description")} />
          <Field label="What was done straight away (optional)" multiline value={f.immediateAction} onChangeText={set("immediateAction")} />
          <Field label="Witnesses (optional)" value={f.witnesses} onChangeText={set("witnesses")} />
        </Card>
        {hurt && (<>
          <Label>Who was hurt or taken ill</Label>
          <Card>
            <Field label="Their name" value={f.injuredName} onChangeText={set("injuredName")} />
            <Pick value={role} options={ROLES.map((r) => [r, r] as const)} onChange={setRole} />
            <Field label="Who they work for (optional)" value={f.injuredEmployer} onChangeText={set("injuredEmployer")} />
            <Field label="The injury or illness" multiline value={f.injuryDetails} onChangeText={set("injuryDetails")} />
            <Field label="Part of the body (optional)" value={f.bodyPart} onChangeText={set("bodyPart")} />
            <T small bold>Treatment</T>
            <Pick value={treatment} options={TREATMENTS} onChange={setTreatment} />
            <Toggle label="They're off work because of it" value={f.offWork} onChange={(v) => setF({ ...f, offWork: v })} />
          </Card>
        </>)}
        {ras.some((r) => r.company === company.code) && (<>
          <Label>Risk assessment it touches (if you know)</Label>
          <Card>
            {picked ? (
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <T style={{ flexShrink: 1 }} bold>{picked.ref} {picked.title}</T>
                <Pressable onPress={() => setRaId(null)} accessibilityRole="button"><T style={{ color: theme.link }}>Change</T></Pressable>
              </View>
            ) : (<>
              <Field label="Find one" placeholder="e.g. working at height" value={raFind} onChangeText={setRaFind} />
              {shown.slice(0, 8).map((r) => (
                <Pressable key={r.id} onPress={() => setRaId(r.id)} accessibilityRole="button" style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
                  <T>{r.ref} {r.title}</T>
                </Pressable>
              ))}
              {shown.length > 8 && <T small muted>{`${shown.length - 8} more: type to narrow it down.`}</T>}
              {shown.length === 0 && <T small muted>None match.</T>}
              <T small muted>Don&apos;t know? Leave it: the H&amp;S lead will link it.</T>
            </>)}
          </Card>
        </>)}
        <Label>Photos (optional)</Label>
        <Card>
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {photos.map((p, i) => (
              <Pressable key={p.uri} onPress={() => setPhotos(photos.filter((_, j) => j !== i))}>
                <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 8 }} />
              </Pressable>
            ))}
          </View>
          {photos.length > 0 && <T small muted>Tap a photo to take it off.</T>}
          {photos.length < 4 && <Button kind="secondary" icon="camera" label="Add a photo" onPress={async () => { const p = await pickPhoto(); if (p) setPhotos([...photos, p]); }} />}
        </Card>
        <Card><Field label="Your phone number (optional)" keyboardType="phone-pad" value={f.reporterContact} onChangeText={set("reporterContact")} /></Card>
        {error && <ErrorText>{error}</ErrorText>}
        <Button kind="danger" icon="send" label="Send the report" busy={busy} onPress={send} />
        <T small muted>Sent as you. The details of anyone hurt are only seen by the H&amp;S leads.</T>
      </Body>
    </>
  );
}
