import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { BackHeader, Body, Button, Card, Empty, ErrorText, Field, Label, T } from "@/components/ui";
import { api, apiBase, errorText } from "@/lib/api";
import { theme } from "@/lib/theme";
import type { AskTurn } from "@/lib/office";

// Ask the Hub (stage 7): the website's Ask, from the phone. Policies and documents, and look-ups across your
// shows, budgets, schedules and who's booked, as you. Same AI and the same limit (30 questions an hour).
// The conversation stays on this screen only; leaving it starts again.
const EXAMPLES = ["What's left on the set budget for my shows?", "Who's booked on the get-in this week?", "How many days' holiday do we carry over?"];

export default function Ask() {
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (text = q) => {
    const question = text.trim();
    if (!question) return;
    setBusy(true); setError(null);
    const history = turns.map(({ role, content }) => ({ role, content }));
    setTurns([...turns, { role: "user", content: question }]); setQ("");
    try {
      const r = await api<{ answer: string; sources: { label: string; href: string }[] }>("/api/knowledge-docs/ask", { json: { question, history } });
      setTurns((t) => [...t, { role: "assistant", content: r.answer, sources: r.sources }]);
    } catch (e) {
      setError(errorText(e));
      setTurns(turns); setQ(question);
    }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Ask the Hub" />
      <Body>
        {turns.length === 0 && (
          <Card>
            <T>{"Ask about PSG's policies and documents, or about your shows: budgets, schedules and who's booked."}</T>
            <T muted small>It only sees what you can see on the website. Answers can take up to a minute.</T>
            {EXAMPLES.map((x) => (
              <Pressable key={x} onPress={() => send(x)} disabled={busy}><T style={{ color: theme.primary, fontWeight: "700" }}>{x}</T></Pressable>
            ))}
          </Card>
        )}
        {turns.map((t, i) => t.role === "user" ? (
          <View key={i} style={{ alignSelf: "flex-end", maxWidth: "88%", backgroundColor: theme.chipBg, padding: 12 }}>
            <T>{t.content}</T>
          </View>
        ) : (
          <Card key={i}>
            <T>{t.content}</T>
            {!!t.sources?.length && (
              <View style={{ gap: 4 }}>
                <T muted small bold>From</T>
                {t.sources.map((x) => (
                  <Pressable key={x.href + x.label} onPress={() => Linking.openURL(x.href.startsWith("http") ? x.href : `${apiBase()}${x.href}`)}>
                    <T small style={{ color: theme.primary }}>{x.label}</T>
                  </Pressable>
                ))}
              </View>
            )}
          </Card>
        ))}
        {busy && <Card><Empty>Thinking… this can take up to a minute.</Empty></Card>}
        {error && <ErrorText>{error}</ErrorText>}
        <Label>{turns.length ? "Ask a follow-up" : "Your question"}</Label>
        <Card>
          <Field label="Question" value={q} onChangeText={setQ} multiline maxLength={4000} placeholder="Type your question" />
          <Button label="Ask" icon="send" onPress={() => send()} busy={busy} disabled={!q.trim()} />
          {turns.length > 0 && <Button label="Start again" kind="secondary" onPress={() => { setTurns([]); setError(null); }} disabled={busy} />}
        </Card>
      </Body>
    </>
  );
}
