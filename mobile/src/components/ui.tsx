import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { font, theme as t } from "@/lib/theme";
import { APP } from "@/lib/variant";
import { dayLabel, fromIso, isoDay, savedLabel } from "@/lib/format";
import { onOutboxChange, readOutbox } from "@/lib/outbox";
import { useUnread } from "@/lib/useUnread";

// The small set of building blocks every screen is made from, so both apps look like the mockups:
// a dark header, white cards with a thin border, square corners, spaced capital labels.

export const headerLogo = APP === "tws" ? require("../../assets/tws-header.png") : require("../../assets/psg-header.png");

/** The dark bar at the top of a tab: logo, the bell, the title. */
export function TabHeader({ title, sub, bell = true }: { title: string; sub?: string; bell?: boolean }) {
  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: t.header }}>
      <View style={s.header}>
        <View style={s.headerTop}>
          <Image source={headerLogo} style={{ height: 30, width: APP === "tws" ? 74 : 51 }} contentFit="contain" accessibilityLabel={APP === "tws" ? "TWS" : "Production Solutions Group"} />
          {bell && <Bell />}
        </View>
        <View>
          <Text style={s.headerTitle}>{title}</Text>
          {sub ? <Text style={{ color: t.headerSub, fontSize: 13, marginTop: 2 }}>{sub}</Text> : null}
        </View>
      </View>
    </SafeAreaView>
  );
}

/** A screen opened from a tab: back arrow and a title. */
export function BackHeader({ title }: { title: string }) {
  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: t.header }}>
      <View style={[s.header, { flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 12 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} style={s.iconButton}>
          <Feather name="chevron-left" size={26} color={t.headerText} />
        </Pressable>
        <Text style={[s.headerTitle, { fontSize: 20, lineHeight: 26, flex: 1 }]} numberOfLines={1}>{title}</Text>
      </View>
    </SafeAreaView>
  );
}

function Bell() {
  const n = useUnread();
  return (
    <Pressable onPress={() => router.push("/inbox")} accessibilityRole="button" accessibilityLabel={n ? `Notifications, ${n} new` : "Notifications"} hitSlop={6} style={s.iconButton}>
      <Feather name="bell" size={23} color={t.headerText} />
      {n > 0 && <View style={s.badge}><Text style={{ color: APP === "tws" ? t.onPrimary : t.text, fontSize: 11, fontWeight: "800" }}>{n > 9 ? "9+" : n}</Text></View>}
    </Pressable>
  );
}

/** The scrolling body under a header. */
export function Body({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }} keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={t.muted} /> : undefined}>
      <Waiting />
      {children}
    </ScrollView>
  );
}

/** "Saved with no signal: 2 to send" while anything waits in the outbox, and any the Hub refused. */
function Waiting() {
  const [items, setItems] = useState<Awaited<ReturnType<typeof readOutbox>>>([]);
  useEffect(() => { readOutbox().then(setItems); return onOutboxChange(setItems); }, []);
  if (!items.length) return null;
  const failed = items.filter((i) => i.error);
  const waiting = items.length - failed.length;
  return (
    <View style={{ gap: 8 }}>
      {waiting > 0 && (
        <View style={[s.banner, { backgroundColor: t.warnBg }]}>
          <Text style={{ color: t.warnText, fontWeight: "700" }}>No signal: saved, will send</Text>
          <Text style={{ color: t.warnText, fontSize: 13 }}>{waiting === 1 ? "1 thing is" : `${waiting} things are`} saved on this phone and will go to the Hub when you&apos;re back online.</Text>
        </View>
      )}
      {failed.map((f) => (
        <Pressable key={f.id} onPress={() => router.push("/outbox")} style={[s.banner, { backgroundColor: "#FDE7E5" }]}>
          <Text style={{ color: t.danger, fontWeight: "700" }}>Not sent: {f.label}</Text>
          <Text style={{ color: t.danger, fontSize: 13 }}>{f.error} Tap to sort it out.</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** "No signal: showing what was saved" or a quiet "Saved 14:32". */
export function SavedLine({ online, savedAt, error }: { online: boolean; savedAt: string | null; error?: string | null }) {
  if (error) return <View style={[s.banner, { backgroundColor: t.warnBg }]}><Text style={{ color: t.warnText }}>{error}</Text></View>;
  if (!online) return (
    <View style={[s.banner, { backgroundColor: t.warnBg }]}>
      <Text style={{ color: t.warnText, fontWeight: "700" }}>No signal</Text>
      <Text style={{ color: t.warnText, fontSize: 13 }}>{savedAt ? `Showing what was saved (${savedLabel(savedAt)}). It updates when you're back online.` : "Open this once with signal to save it to your phone."}</Text>
    </View>
  );
  return null;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={[font.label, { color: t.muted }]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function T({ children, muted, bold, small, danger, style }: { children: ReactNode; muted?: boolean; bold?: boolean; small?: boolean; danger?: boolean; style?: object }) {
  return <Text style={[{ color: danger ? t.danger : muted ? t.muted : t.text, fontSize: small ? 13 : 15, fontWeight: bold ? "700" : "400", lineHeight: small ? 18 : 21 }, style]}>{children}</Text>;
}

export function H2({ children }: { children: ReactNode }) {
  return <Text style={{ color: t.text, fontSize: 17, fontWeight: "800", lineHeight: 22 }}>{children}</Text>;
}

export function Chip({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "warn" | "ok" | "danger" }) {
  const [bg, fg] = tone === "warn" ? [t.warnBg, t.warnText] : tone === "ok" ? [t.okBg, t.okText] : tone === "danger" ? ["#FDE7E5", t.danger] : [t.chipBg, t.chipText];
  return <Text style={{ backgroundColor: bg, color: fg, fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 4, alignSelf: "flex-start", overflow: "hidden" }}>{children}</Text>;
}

export function Button({ label, onPress, kind = "primary", disabled, busy, icon }: { label: string; onPress: () => void; kind?: "primary" | "secondary" | "danger"; disabled?: boolean; busy?: boolean; icon?: keyof typeof Feather.glyphMap }) {
  const bg = kind === "primary" ? t.primary : t.panel;
  const fg = kind === "primary" ? t.onPrimary : kind === "danger" ? t.danger : t.primary === "#B8895A" ? t.text : t.primary;
  const border = kind === "primary" ? t.primary : kind === "danger" ? t.danger : t.border;
  return (
    <Pressable hitSlop={4} accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [s.button, { backgroundColor: bg, borderColor: border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      {busy ? <ActivityIndicator color={fg} /> : (
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          {icon && <Feather name={icon} size={18} color={fg} />}
          <Text style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** A tappable line in a list: title, a line under it, an optional chip, and a chevron. */
export function Row({ title, sub, right, onPress, icon }: { title: string; sub?: string | null; right?: ReactNode; onPress?: () => void; icon?: keyof typeof Feather.glyphMap }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [s.row, { opacity: pressed ? 0.7 : 1 }]}>
      {icon && <Feather name={icon} size={20} color={t.primary === "#B8895A" ? t.chipText : t.primary} />}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "700" }}>{title}</Text>
        {sub ? <Text style={{ color: t.muted, fontSize: 13, lineHeight: 18 }}>{sub}</Text> : null}
      </View>
      {right}
      {onPress && <Feather name="chevron-right" size={20} color={t.muted} />}
    </Pressable>
  );
}

export function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />;
}

export function Field({ label, hint, ...props }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.muted, fontSize: 13, fontWeight: "700" }}>{label}</Text>
      <TextInput placeholderTextColor={t.muted} {...props}
        style={[s.input, props.multiline && { minHeight: 84, textAlignVertical: "top" }]} />
      {hint ? <Text style={{ color: t.muted, fontSize: 12 }}>{hint}</Text> : null}
    </View>
  );
}

/** A date, picked from the phone's own calendar. Value is YYYY-MM-DD or "". */
export function DateField({ label, value, onChange, minimum }: { label: string; value: string; onChange: (v: string) => void; minimum?: Date }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.muted, fontSize: 13, fontWeight: "700" }}>{label}</Text>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? dayLabel(fromIso(value)) : "choose a date"}`} style={[s.input, { justifyContent: "center" }]}>
        <Text style={{ color: value ? t.text : t.muted, fontSize: 16 }}>{value ? dayLabel(fromIso(value)) + " " + fromIso(value).getFullYear() : "Choose a date"}</Text>
      </Pressable>
      {open && (
        <DateTimePicker value={value ? fromIso(value) : new Date()} mode="date" minimumDate={minimum} display={Platform.OS === "ios" ? "inline" : "default"}
          onChange={(e, d) => { if (Platform.OS !== "ios") setOpen(false); if (e.type === "set" && d) onChange(isoDay(d)); }} />
      )}
    </View>
  );
}

/** A time of day, picked from the phone's own clock. Value is HH:MM or "". */
export function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const asDate = () => { const d = new Date(); const [h, m] = (value || "09:00").split(":").map(Number); d.setHours(h, m, 0, 0); return d; };
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Text style={{ color: t.muted, fontSize: 13, fontWeight: "700" }}>{label}</Text>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={`${label}: ${value || "choose a time"}`} style={[s.input, { justifyContent: "center" }]}>
        <Text style={{ color: value ? t.text : t.muted, fontSize: 16 }}>{value || "Choose"}</Text>
      </Pressable>
      {open && (
        <DateTimePicker value={asDate()} mode="time" is24Hour display={Platform.OS === "ios" ? "spinner" : "default"}
          onChange={(e, d) => { if (Platform.OS !== "ios") setOpen(false); if (e.type === "set" && d) onChange(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`); }} />
      )}
    </View>
  );
}

export function Toggle({ label, sub, value, onChange, disabled }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={[s.row, { opacity: disabled ? 0.6 : 1 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "700" }}>{label}</Text>
        {sub ? <Text style={{ color: t.muted, fontSize: 13 }}>{sub}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: t.primary, false: t.border }} accessibilityLabel={label} />
    </View>
  );
}

/** Choose one of a few options. */
export function Segments<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    // More than four wrap onto a second row (four to a row) rather than squashing
    <View style={{ flexDirection: "row", flexWrap: "wrap", borderWidth: 1, borderColor: t.border }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ flexGrow: 1, flexBasis: options.length > 4 ? "25%" : 0, minHeight: 44, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.primary : t.panel }}>
            <Text style={{ color: on ? t.onPrimary : t.text, fontWeight: on ? "700" : "500", fontSize: 14 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <Text style={{ color: t.muted, fontSize: 14, lineHeight: 20 }}>{children}</Text>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <Text style={{ color: t.danger, fontSize: 14 }}>{children}</Text> : null;
}

export const s = StyleSheet.create({
  header: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 18, gap: 12 },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  headerTitle: { color: t.headerText, fontSize: 28, lineHeight: 32, fontWeight: "800" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badge: { position: "absolute", top: 5, right: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: t.tint, alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  card: { backgroundColor: t.panel, borderWidth: 1, borderColor: t.border, padding: 16, gap: 10 },
  button: { borderWidth: 2, minHeight: 48, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  input: { borderWidth: 1, borderColor: t.border, backgroundColor: t.panel, color: t.text, borderRadius: 4, minHeight: 48, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, letterSpacing: 0 }, // letterSpacing: iOS can carry the sign-in code box's wide spacing into later boxes
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 8 },
  banner: { padding: 12, gap: 2 },
});
