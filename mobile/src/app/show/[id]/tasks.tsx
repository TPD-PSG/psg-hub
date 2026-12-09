import { useState } from "react";
import { Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { BackHeader, Body, Card, Empty, ErrorText, Label, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { day } from "@/lib/crew";
import { theme } from "@/lib/theme";
import { showDo, showKey, type ShowTask, type ShowView } from "@/lib/show";

// Tasks (stage 4): only the lists the PM shared with crew. Tick one done (or not); the Hub keeps who ticked
// it and when. With no signal the tick is kept and sent later.
const stamp = (iso: string) => `${day(iso)} ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;

export default function Tasks() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSaved<ShowView>(showKey(id), `/api/crew-app/shows/${id}`);
  const [error, setError] = useState<string | null>(null);
  const x = s.data;
  if (!x) return (<><BackHeader title="Tasks" /><Body><Card><Empty>Loading…</Empty></Card></Body></>);

  const tick = async (t: ShowTask) => {
    const done = !t.done;
    setError(null);
    const now = new Date().toISOString();
    const set = (y: ShowTask): ShowTask => (y.id === t.id ? { ...y, done, status: done ? "done" : "todo", doneByName: done ? "You" : null, doneAt: done ? now : null } : y);
    s.set({ ...x, lists: x.lists.map((l) => ({ ...l, tasks: l.tasks.map(set) })) });
    try { await showDo(x.id, { do: "task", taskId: t.id, done }, `${done ? "Done" : "Not done"}: ${t.title}`); }
    catch (e) { setError(errorText(e)); s.refresh(); }
  };

  return (
    <>
      <BackHeader title="Tasks" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        {error && <ErrorText>{error}</ErrorText>}
        {x.lists.length === 0 && <Card><Empty>The PM hasn&apos;t shared any task lists with crew on this show.</Empty></Card>}
        {x.lists.map((l) => (
          <View key={l.id} style={{ gap: 8 }}>
            <Label>{l.name}</Label>
            <Card>
              {l.tasks.length === 0 && <Empty>Nothing on this list.</Empty>}
              {l.tasks.map((t) => (
                <Pressable key={t.id} onPress={() => tick(t)} accessibilityRole="checkbox" accessibilityState={{ checked: t.done }}
                  style={{ flexDirection: "row", gap: 12, alignItems: "flex-start", paddingVertical: 6 }}>
                  <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: t.done ? theme.okText : theme.border, backgroundColor: t.done ? theme.okText : "transparent", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
                    {t.done && <Feather name="check" size={16} color="#fff" />}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T bold style={t.done ? { textDecorationLine: "line-through", opacity: 0.6 } : undefined}>{t.title}</T>
                    {t.description ? <T small muted>{t.description}</T> : null}
                    {t.done && t.doneByName ? <T small muted>Done by {t.doneByName}{t.doneAt ? `, ${stamp(t.doneAt)}` : ""}</T>
                      : t.dueDate ? <T small muted>Due {day(t.dueDate)}</T> : null}
                  </View>
                </Pressable>
              ))}
            </Card>
          </View>
        ))}
      </Body>
    </>
  );
}
