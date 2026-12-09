import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, Field, Label, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { CONTACT_LABELS, dialable, type ContactKind, type Contacts } from "@/lib/office";

// Contacts (stage 7): one search across show contacts, venues, crew, suppliers, clients and PSG staff, each
// as your Hub areas allow, with Call and Email. Needs a signal (nothing is kept on the phone).
export default function ContactsScreen() {
  const [q, setQ] = useState("");
  const [d, setD] = useState<Contacts | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await api<Contacts>(`/api/staff-app/contacts?q=${encodeURIComponent(text)}`);
        if (live) { setD(r); setError(null); }
      } catch (e) { if (live) setError(errorText(e)); }
      if (live) setBusy(false);
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const shown = q.trim().length >= 2 ? d : null;
  const groups = shown ? (Object.keys(CONTACT_LABELS) as ContactKind[]).map((k) => ({ k, rows: shown.results.filter((r) => r.kind === k) })).filter((g) => g.rows.length) : [];

  return (
    <>
      <BackHeader title="Contacts" />
      <Body>
        <Card>
          <Field label="Search" value={q} onChangeText={setQ} placeholder="Name, company, role or venue" autoCorrect={false} autoFocus />
          {shown && <T muted small>Searching {shown.kinds.map((k) => (k === "staff" ? "PSG staff" : CONTACT_LABELS[k].toLowerCase())).join(", ")}.</T>}
        </Card>
        {q.trim().length >= 2 && error && <ErrorText>{error}</ErrorText>}
        {q.trim().length >= 2 && !busy && shown && !shown.results.length && <Card><Empty>{`Nobody matching “${q.trim()}”.`}</Empty></Card>}
        {groups.map((g) => (
          <View key={g.k} style={{ gap: 8 }}>
            <Label>{CONTACT_LABELS[g.k]}</Label>
            <Card>
              {g.rows.map((c, i) => {
                const tel = dialable(c.phone);
                return (
                  <View key={c.key} style={{ gap: 6 }}>
                    {i > 0 && <Divider />}
                    <T bold>{c.name}</T>
                    {(c.role || c.org) && <T muted small>{[c.role, c.org].filter(Boolean).join(" · ")}</T>}
                    {c.phone && <T small>{c.phone}</T>}
                    {c.email && <T small muted>{c.email}</T>}
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {tel && <View style={{ flex: 1 }}><Button label="Call" icon="phone" kind="secondary" onPress={() => Linking.openURL(`tel:${tel}`)} /></View>}
                      {c.email && <View style={{ flex: 1 }}><Button label="Email" icon="mail" kind="secondary" onPress={() => Linking.openURL(`mailto:${c.email}`)} /></View>}
                    </View>
                  </View>
                );
              })}
            </Card>
          </View>
        ))}
        {!q.trim() && <T muted small>{"Staff mobile numbers aren't shared by the Hub, so PSG staff show an email address only."}</T>}
      </Body>
    </>
  );
}
