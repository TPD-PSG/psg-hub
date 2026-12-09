import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { router } from "expo-router";
import { BackHeader, Body, Button, Card, Chip, Divider, Empty, ErrorText, Field, Label, Row, T } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { formWith, pickPhoto, type Photo } from "@/lib/photo";
import { pounds, type ShowsList } from "@/lib/pmShows";
import { theme } from "@/lib/theme";
import type { InvoiceRead } from "@/lib/office";

// Snap a supplier invoice (stage 7): pick the show, photograph the invoice (or choose a PDF), and the Hub's
// invoice reader fills in the details and suggests the budget line, as Attach invoice does on the website.
// It uses paid AI, the same cost as uploading an invoice there. Check it, pick the line, and file it.
type Pick = { lineId: number; expenseId: number | null; rank: number };
const num = (s: string) => (s.trim() === "" ? "" : String(Number(s.replace(/[£,\s]/g, ""))));

export default function InvoiceSnap() {
  const shows = useSaved<ShowsList>("staff-shows", "/api/staff-app/shows");
  const [show, setShow] = useState<{ id: number; name: string } | null>(null);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [read, setRead] = useState<InvoiceRead | null>(null);
  const [f, setF] = useState({ supplier: "", invoiceNumber: "", poNumber: "", issueDate: "", dueDate: "", net: "", vat: "", gross: "", description: "" });
  const [pick, setPick] = useState<Pick | null>(null);
  const [allLines, setAllLines] = useState(false);
  const [dup, setDup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const snap = async () => {
    if (!show) return;
    const p = await pickPhoto(true);
    if (!p) return;
    setPhoto(p); setBusy(true); setError(null); setRead(null); setPick(null); setDup(null);
    try {
      const r = await api<InvoiceRead>("/api/invoice-match/read", { form: formWith({ productionId: String(show.id) }, p) });
      setRead(r);
      const x = r.facts, s = (n: number | null) => (n == null ? "" : String(n));
      setF({ supplier: x.supplier ?? "", invoiceNumber: x.invoiceNumber ?? "", poNumber: x.poNumber ?? "", issueDate: x.issueDate ?? "", dueDate: x.dueDate ?? "", net: s(x.net), vat: s(x.vat), gross: s(x.gross), description: x.summary ?? "" });
      const top = r.suggestions[0];
      if (top) setPick({ lineId: top.lineId, expenseId: top.expenseId, rank: 0 });
    } catch (e) { setError(errorText(e)); setPhoto(null); }
    setBusy(false);
  };

  const file = async (again = false) => {
    if (!photo || !pick || !read) return;
    setBusy(true); setError(null);
    const top = read.suggestions[0];
    try {
      await api("/api/invoice-match/attach", { form: formWith({
        lineId: String(pick.lineId), expenseId: pick.expenseId ? String(pick.expenseId) : "",
        supplier: f.supplier, invoiceNumber: f.invoiceNumber, poNumber: f.poNumber, issueDate: f.issueDate, dueDate: f.dueDate,
        net: num(f.net), vat: num(f.vat), gross: num(f.gross), description: f.description,
        issuedForPayment: "false", confirmDuplicate: again ? "true" : "false", rank: String(pick.rank),
        topLineId: top ? String(top.lineId) : "", topExpenseId: top?.expenseId ? String(top.expenseId) : "",
      }, photo) });
      const line = read.lines.find((l) => l.lineId === pick.lineId);
      setDone(`Filed on ${line ? `${line.department}: ${line.description}` : "the budget"}${f.gross ? ` (${pounds(Number(num(f.gross)))} gross)` : ""}.`);
      setDup(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body.duplicate) setDup(e.message);
      else setError(errorText(e));
    }
    setBusy(false);
  };

  const restart = () => { setPhoto(null); setRead(null); setPick(null); setDone(null); setDup(null); setError(null); };

  if (done) return (
    <>
      <BackHeader title="Invoice filed" />
      <Body>
        <Card>
          <T bold>{done}</T>
          <T muted>{"It's on the show's budget with the invoice attached. Finance see it there."}</T>
          <Button label="Snap another" icon="camera" onPress={restart} />
          <Button label="Open the budget" kind="secondary" onPress={() => router.push(`/production/${show!.id}/budget`)} />
        </Card>
      </Body>
    </>
  );

  const lines = read?.lines ?? [];
  const isPicked = (lineId: number, expenseId: number | null) => pick?.lineId === lineId && pick.expenseId === expenseId;

  return (
    <>
      <BackHeader title="Snap an invoice" />
      <Body>
        {error && <ErrorText>{error}</ErrorText>}
        {!show ? (
          <>
            <Label>Which show is it for?</Label>
            <Card>
              {!shows.data ? <Empty>Loading…</Empty> : !shows.data.budget ? <Empty>{"Your login can't see show budgets."}</Empty> : shows.data.shows.filter((x) => x.status !== "closed").map((x, i) => (
                <View key={x.id}>
                  {i > 0 && <Divider />}
                  <Row title={x.name} sub={x.venue} onPress={() => setShow({ id: x.id, name: x.name })} />
                </View>
              ))}
            </Card>
          </>
        ) : !read ? (
          <Card>
            <T bold>{show.name}</T>
            <T muted>Photograph the whole invoice, flat and in good light, or choose the PDF.</T>
            <Button label={busy ? "Reading the invoice…" : "Photograph the invoice"} icon="camera" onPress={snap} busy={busy} />
            {busy && <T muted small>Reading can take up to a minute.</T>}
            <Button label="Choose another show" kind="secondary" onPress={() => setShow(null)} disabled={busy} />
          </Card>
        ) : (
          <>
            <Card>
              <T bold>{show.name}</T>
              {photo && photo.type.startsWith("image/") && <Image source={{ uri: photo.uri }} style={{ height: 160, resizeMode: "contain" }} />}
              {read.readError ? <T danger small>{read.readError}</T> : <T muted small>{"Check what the Hub read, and change anything that's wrong."}</T>}
              {read.duplicate && <Chip tone="warn">{`Already filed? ${read.duplicate.invoiceNumber} is on ${read.duplicate.lineLabel}`}</Chip>}
            </Card>
            <Label>The invoice</Label>
            <Card>
              <Field label="Supplier" value={f.supplier} onChangeText={set("supplier")} />
              <Field label="Invoice number" value={f.invoiceNumber} onChangeText={set("invoiceNumber")} autoCapitalize="characters" />
              <Field label="PO number (if it has one)" value={f.poNumber} onChangeText={set("poNumber")} autoCapitalize="characters" />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Net £" value={f.net} onChangeText={set("net")} keyboardType="decimal-pad" /></View>
                <View style={{ flex: 1 }}><Field label="VAT £" value={f.vat} onChangeText={set("vat")} keyboardType="decimal-pad" /></View>
                <View style={{ flex: 1 }}><Field label="Gross £" value={f.gross} onChangeText={set("gross")} keyboardType="decimal-pad" /></View>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Date (YYYY-MM-DD)" value={f.issueDate} onChangeText={set("issueDate")} /></View>
                <View style={{ flex: 1 }}><Field label="Due (YYYY-MM-DD)" value={f.dueDate} onChangeText={set("dueDate")} /></View>
              </View>
              <Field label="What it's for" value={f.description} onChangeText={set("description")} hint="Needed if it goes on as a new spend item." />
            </Card>
            <Label>Where it goes</Label>
            {read.suggestions.length > 0 && (
              <Card>
                <T muted small>Suggested</T>
                {read.suggestions.map((sg, i) => (
                  <Pressable key={`${sg.lineId}:${sg.expenseId}`} onPress={() => setPick({ lineId: sg.lineId, expenseId: sg.expenseId, rank: i })}
                    style={{ gap: 2, padding: 8, borderWidth: 2, borderColor: isPicked(sg.lineId, sg.expenseId) ? theme.primary : theme.border }}>
                    <T bold>{sg.lineLabel}</T>
                    <T small>{sg.expenseLabel ?? "New spend item on this line"}</T>
                    <T muted small>{[sg.confidence === "high" ? "Good match" : sg.confidence === "medium" ? "Likely" : "Possible", ...sg.reasons].join(" · ")}</T>
                  </Pressable>
                ))}
              </Card>
            )}
            <Card>
              <Pressable onPress={() => setAllLines(!allLines)}><T bold style={{ color: theme.primary }}>{allLines ? "Hide the budget lines" : "Choose the line yourself"}</T></Pressable>
              {allLines && lines.map((l) => (
                <View key={l.lineId} style={{ gap: 4 }}>
                  <Divider />
                  <T bold>{l.department}: {l.description}</T>
                  <T muted small>{pounds(l.net)} of {pounds(l.allocation)}</T>
                  {[{ expenseId: null as number | null, label: "New spend item" }, ...l.items.map((x) => ({ expenseId: x.expenseId as number | null, label: [x.description, x.supplier, x.poNumber].filter(Boolean).join(" · ") }))].map((x) => (
                    <Pressable key={`${l.lineId}:${x.expenseId}`} onPress={() => setPick({ lineId: l.lineId, expenseId: x.expenseId, rank: -1 })}
                      style={{ padding: 8, borderWidth: 2, borderColor: isPicked(l.lineId, x.expenseId) ? theme.primary : theme.border }}>
                      <T small>{x.label}</T>
                    </Pressable>
                  ))}
                </View>
              ))}
            </Card>
            {dup ? (
              <Card>
                <T danger>{dup}</T>
                <Button label="File it again anyway" onPress={() => file(true)} busy={busy} />
                <Button label="Don't file it" kind="secondary" onPress={restart} />
              </Card>
            ) : (
              <Button label="File the invoice" icon="check" onPress={() => file(false)} busy={busy} disabled={!pick || (!f.gross.trim() && !f.net.trim()) || (!pick.expenseId && !f.description.trim())} />
            )}
            <Button label="Start again" kind="secondary" onPress={restart} disabled={busy} />
          </>
        )}
      </Body>
    </>
  );
}
