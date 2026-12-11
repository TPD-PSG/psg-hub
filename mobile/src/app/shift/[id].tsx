import { useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, H2, Label, Row, SavedLine, T, Toggle } from "@/components/ui";
import { api, ApiError, errorText, isOffline } from "@/lib/api";
import { enqueue } from "@/lib/outbox";
import { useSaved } from "@/lib/session";
import { packHtml, type InfoPack } from "@/lib/pack";
import { answerBooking, callNumber, day, hhmm, openMaps, span, todayIso, whereNow, type Clock, type Job, type Stay } from "@/lib/crew";

// One shift (stage 3): clock in and out (works with no signal: the time you pressed is kept), the
// day's briefing to sign first, your days and calls, where (Directions), who to report to (Call),
// your hotel, what to wear, kit, notes, who else is on, the info pack, and add an expense.
// Stage 7n: the info pack (job sheet) opens as a PDF made on the phone, and is saved so it opens with no signal.
const yesterday = () => new Date(Date.now() - 86400_000).toISOString().slice(0, 10);

export default function ShiftScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<Job>(`crew-shift-${id}`, `/api/crew-app/shifts/${id}`);
  const stays = useSaved<{ stays: Stay[] }>("crew-stays", "/api/crew-app/stays");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [saying, setSaying] = useState(false);
  const [note, setNote] = useState("");
  const [brief, setBrief] = useState<{ agree: boolean; name: string } | null>(null);
  const d = s.data;
  const pk = useSaved<InfoPack>(`crew-shift-pack-${id}`, d?.hasPack && d.token ? `/api/crew-booking/${d.token}/pack` : null);
  const [making, setMaking] = useState(false);
  const openPack = async () => {
    const pack = pk.data && Array.isArray(pk.data.days) ? pk.data : null;
    if (!pack) { setError(pk.online ? "The info pack isn't ready yet. Try again in a moment." : "The info pack hasn't been saved on this phone yet. Open it once with signal."); return; }
    setMaking(true); setError(null);
    try {
      const { uri } = await Print.printToFileAsync({ html: packHtml(pack) });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Crew info pack" });
      else setError("This phone can't open files.");
    } catch { setError("Couldn't make the PDF. Try again."); }
    setMaking(false);
  };

  const setClock = (clock: Clock | null) => d && s.set({ ...d, clock });

  const clockAct = async (action: "in" | "out") => {
    if (!d?.clock) return;
    if (action === "in" && d.clock.briefing && !brief) { setError(null); setBrief({ agree: false, name: "" }); return; }
    setBusy(true); setError(null); setMsg(null);
    const pressed = new Date();
    const body = { pickId: d.id, action, pressedAt: pressed.toISOString(), ...(action === "in" && brief ? { signOff: brief } : {}), ...(await whereNow()) };
    try {
      const r = await api<{ clock: Clock }>("/api/crew-app/clock", { json: body });
      setBrief(null); setClock(r.clock);
    } catch (e) {
      if (isOffline(e)) {
        await enqueue({ label: `Clock ${action} at ${hhmm(pressed)}: ${d.job.role}, ${d.job.name}`, method: "POST", path: "/api/crew-app/clock", json: body });
        setBrief(null);
        setClock(action === "in" ? { ...d.clock, inTime: hhmm(pressed), canIn: false, canOut: true, waiting: true } : { ...d.clock, outTime: hhmm(pressed), canOut: false, waiting: true });
        setMsg(`No signal: clocked ${action} at ${hhmm(pressed)} on this phone. It goes to the Hub with that time when you're back online.`);
      } else {
        setError(errorText(e));
        const b = e instanceof ApiError ? e.body.briefing : null;
        if (typeof b === "string") setClock({ ...d.clock, briefing: b });
      }
    }
    setBusy(false);
  };

  const answer = async (a: "accepted" | "declined") => {
    if (!d) return;
    setBusy(true); setError(null);
    try {
      const r = await answerBooking(d.token, a, note, `${a === "accepted" ? "Accept" : "Can't do"}: ${d.job.role}, ${d.job.name}`);
      if (r === "saved") { setMsg("No signal: your answer is saved on this phone and goes when you're back online."); s.set({ ...d, canAnswer: false, canWithdraw: false }); }
      else await s.refresh();
      setSaying(false); setNote("");
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  if (!d) return (<><BackHeader title="Shift" /><Body><SavedLine online={s.online} savedAt={s.savedAt} error={s.error} /><Card><Empty>{s.error ?? "Loading the job…"}</Empty></Card></Body></>);
  const j = d.job, c = d.clock;
  const myStays = stays.data?.stays.filter((x) => x.pickId === d.id) ?? [];
  // With no signal, only a clock saved for today (or last night's shift) can be used
  const clockUsable = !!c && (s.online || c.date === todayIso() || (c.date === yesterday() && c.canOut));
  const person = (who: string, name: string, phone: string | null) => (
    <Row title={name} sub={phone ? `${who} · ${phone}` : `${who} · no number on file`} right={phone ? <Chip>Call</Chip> : undefined} onPress={phone ? () => callNumber(phone) : undefined} />
  );

  return (
    <>
      <BackHeader title={j.role} />
      <Body refreshing={s.loading} onRefresh={() => { s.refresh(); stays.refresh(); }}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{j.name}</H2>
          <T bold>{span(j.first, j.last)} <T muted>· {d.cancelled ? "Cancelled" : d.statusLabel}</T></T>
          <T muted>{d.message}</T>
        </Card>
        {msg && <Card><T>{msg}</T></Card>}
        <ErrorText>{error}</ErrorText>

        {c && clockUsable && (
          <Card>
            <Label>{c.date === todayIso() ? "Today" : day(c.date)}{c.call ? ` · call ${c.call}` : ""}</Label>
            {c.outTime ? <T>Clocked in at <T bold>{c.inTime}</T> and out at <T bold>{c.outTime}</T>. {c.waiting ? "Waiting to send." : "Your times have gone to the PM to confirm."}</T>
              : c.inTime ? <T>Clocked in at <T bold>{c.inTime}</T>.{c.waiting ? " Waiting to send." : ""}</T>
              : c.wait ? <T muted>{c.wait}.</T>
              : <T>Clock in when you arrive{c.earliest ? ` (from ${c.earliest})` : ""}. You&apos;re paid from your call.</T>}
            {c.canIn && brief && c.briefing && (
              <View style={{ gap: 10 }}>
                <H2>Today&apos;s briefing</H2>
                <T>{c.briefing}</T>
                <Toggle label="I've read and understood today's briefing" value={brief.agree} onChange={(v) => setBrief({ ...brief, agree: v })} />
                <Field label="Your name, to sign" value={brief.name} onChangeText={(v) => setBrief({ ...brief, name: v })} autoComplete="name" maxLength={120} />
              </View>
            )}
            {c.canIn && <Button label={brief ? "Sign and clock in" : "Clock in"} icon="log-in" onPress={() => clockAct("in")} busy={busy} disabled={!!brief && (!brief.agree || brief.name.trim().length < 2)} />}
            {c.canIn && brief && <Button kind="secondary" label="Not now" onPress={() => { setBrief(null); setError(null); }} />}
            {c.canOut && <Button label="Clock out" icon="log-out" onPress={() => clockAct("out")} busy={busy} />}
            {(c.canIn || c.canOut) && <T small muted>We ask your phone where you are when you clock in and out. If you say no, you can still clock in; the PM sees it wasn&apos;t shared. With no signal, the time you press is kept.</T>}
            {c.noLocation && <T small muted>Your location wasn&apos;t shared.</T>}
          </Card>
        )}

        {(d.canAnswer || d.canWithdraw) && !saying && (
          <View style={{ gap: 8 }}>
            {d.canAnswer && <Button label={d.status === "pencil" ? "I can hold the dates" : "Accept"} icon="check" onPress={() => answer("accepted")} busy={busy} />}
            <Button kind="secondary" label={d.canWithdraw ? "I can't make it any more" : "I can't do it"} onPress={() => { setSaying(true); setNote(""); }} />
          </View>
        )}
        {saying && (
          <Card>
            <Field label={d.canWithdraw ? "Sorry to hear that. What's happened? (optional)" : "Anything to tell us? (optional)"} value={note} onChangeText={setNote} multiline maxLength={500} />
            <Button kind="danger" label="Tell them I can't" onPress={() => (d.canWithdraw ? Alert.alert("Can't make it?", "Your place opens again and the PM is told.", [{ text: "Back", style: "cancel" }, { text: "Tell them", style: "destructive", onPress: () => answer("declined") }]) : answer("declined"))} busy={busy} />
            <Button kind="secondary" label="Back" onPress={() => setSaying(false)} />
          </Card>
        )}

        <Label>Your days and calls</Label>
        <Card>{j.days.length ? j.days.map((x) => <T key={x}>• {x}</T>) : <Empty>Times to follow.</Empty>}</Card>

        {j.where && (<><Label>Where</Label><Card><T>{j.where}</T><Button kind="secondary" icon="navigation" label="Directions" onPress={() => openMaps(j.where!)} /></Card></>)}

        <Label>Who to report to</Label>
        <Card>
          {j.youAreChief ? <T>You&apos;re the crew chief on this one.</T> : j.chief ? person("Crew chief", j.chief.name, j.chief.phone) : j.hasChief ? <T muted>The crew chief will be confirmed.</T> : null}
          {j.pm && person("Production manager", j.pm.name, j.pm.phone)}
          {j.phone && person("Office", j.company, j.phone)}
          {!j.youAreChief && !j.chief && !j.hasChief && !j.pm && !j.phone && <T muted>The office will tell you who to report to.</T>}
        </Card>

        {myStays.length > 0 ? (
          <>
            <Label>Your stay</Label>
            <Card>
              {myStays.map((x, i) => (
                <View key={x.id}>
                  {i > 0 && <Divider />}
                  <Row icon="moon" title={x.hotel} sub={`${day(x.checkIn)} to ${day(x.checkOut)} · ${x.nights} night${x.nights === 1 ? "" : "s"}`} onPress={() => router.push(`/stay/${x.id}`)} />
                </View>
              ))}
            </Card>
          </>
        ) : (j.hotel || j.hotelNote) ? (<><Label>Hotel</Label><Card><T>{j.hotel}</T>{j.hotelNote ? <T muted>{j.hotelNote}</T> : null}</Card></>) : null}

        {j.wear && (<><Label>What to wear</Label><Card><T>{j.wear}</T></Card></>)}
        {(j.kit?.all || (j.kit?.days.length ?? 0) > 0) && (<><Label>Kit to bring</Label><Card>{j.kit!.all ? <T>{j.kit!.all}</T> : null}{j.kit!.days.map((x) => <T key={x}>• {x}</T>)}</Card></>)}
        {j.notes && (<><Label>Notes</Label><Card><T>{j.notes}</T></Card></>)}
        {j.others.length > 0 && (<><Label>{`Who else is on (${j.others.length})`}</Label><Card>{j.others.map((o, i) => <T key={i}><T bold>{o.name}</T> <T muted>· {o.role}</T></T>)}</Card></>)}

        {j.youAreChief && !d.cancelled && <Card><Row icon="star" title="Rate your crew" sub="Only you and the office see your ratings" onPress={() => router.push(`/rate/${d.id}`)} /></Card>}
        {d.hasPack && <Button kind="secondary" icon="file" label="Crew info pack (PDF)" busy={making} onPress={openPack} />}
        {d.hasPack && <Button kind="secondary" icon="plus" label="Add an expense" onPress={() => router.push(`/expense-new?pick=${d.id}`)} />}
      </Body>
    </>
  );
}
