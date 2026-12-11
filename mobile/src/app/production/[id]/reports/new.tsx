import { useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Button, Card, DateField, ErrorText, Field, T } from "@/components/ui";
import { errorText } from "@/lib/api";
import { staffDo } from "@/lib/staff";
import { todayIso } from "@/lib/crew";

// Write a show report by hand (stage 7m): the date, venue, which show, how many were in and the notes.
// Start a line with **Heading** to make a section the Hub can flag. With no signal it's kept and sent later.
export default function NewShowReport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [date, setDate] = useState(todayIso());
  const [venue, setVenue] = useState("");
  const [performance, setPerformance] = useState("");
  const [attendance, setAttendance] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const save = async () => {
    const att = attendance.trim();
    if (att && !/^\d+$/.test(att)) { setError("How many were in: a whole number"); return; }
    if (!notes.trim() && !performance.trim()) { setError("Say which show it was, or write some notes"); return; }
    setBusy(true); setError(null);
    try {
      const r = await staffDo(`/api/productions/${id}/show-reports`, "POST", { reportDate: date, venue: venue.trim(), performance: performance.trim(), attendance: att, notes: notes.trim() }, `Show report ${date}`);
      if (r === "saved") { setDone("No signal: it's saved on the phone and goes to the Hub when you're back online."); setBusy(false); return; }
      router.back();
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Write a report" />
      <Body>
        <Card>
          <DateField label="Date" value={date} onChange={setDate} />
          <Field label="Which show (optional)" placeholder="e.g. Evening 7:30pm" value={performance} onChangeText={setPerformance} />
          <Field label="Venue (optional)" value={venue} onChangeText={setVenue} />
          <Field label="How many were in (optional)" keyboardType="number-pad" value={attendance} onChangeText={setAttendance} />
          <Field label="Notes" hint="Start a line with **Heading** (e.g. **Sound**) to make a section" multiline value={notes} onChangeText={setNotes} style={{ minHeight: 160, textAlignVertical: "top" }} />
          {error && <ErrorText>{error}</ErrorText>}
          {done ? <T>{done}</T> : <Button icon="check" label="Save the report" busy={busy} onPress={save} />}
        </Card>
      </Body>
    </>
  );
}
