import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { Feather } from "@expo/vector-icons";
import { ApiError, errorText } from "@/lib/api";
import { useSession } from "@/lib/session";
import { APP } from "@/lib/variant";

// Agreed 9 Dec. PSG Hub: navy all over, the full-colour PSG logo filling a white box near the top,
// "PSG HUB" under it, then "Welcome back", Face ID and "Email me a sign-in code". TWS Hub: charcoal
// with a brass edge and the TWS logo (TWS Hub mockups). No passwords: an emailed 6-figure code.

const LOOK = APP === "tws"
  ? { bg: "#2F3236", text: "#FFFFFF", soft: "#D9D3C9", accent: "#B8895A", onAccent: "#1E1A14", edge: "#B8895A" }
  : { bg: "#000C3B", text: "#FFFFFF", soft: "#C9D2F0", accent: "#C9D2F0", onAccent: "#000C3B", edge: null };

type Step = "start" | "email" | "code";

export default function SignIn() {
  const { session, askForCode, signInWithCode, unlock, signOut, faceId } = useSession();
  const locked = session.status === "locked";
  const [step, setStep] = useState<Step>("start");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  // Staff logins (two-step sign-in, 13 Dec 2026): the authenticator app's code after the emailed one
  const [needApp, setNeedApp] = useState(false);
  const [appCode, setAppCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const sendCode = () => run(async () => {
    const e = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("Type your email address.");
    await askForCode(e);
    setCode(""); setStep("code");
    setNote(`If ${e} has a Hub login, a code is on its way. It works for 10 minutes.`);
  });
  const checkCode = () => run(async () => {
    if (!/^\d{6}$/.test(code.trim())) throw new Error("Type the 6 figures from the email.");
    if (needApp && !appCode.trim()) throw new Error("Type the code from your authenticator app.");
    try {
      await signInWithCode(email.trim(), code.trim(), needApp ? appCode.trim() : undefined);
    } catch (e) {
      // The Hub asks for the authenticator code: show its box (the emailed code still works)
      if (e instanceof ApiError && e.body.twoStep) { setNeedApp(true); if (!needApp) { setAppCode(""); return; } }
      throw e;
    }
  });
  const useFace = () => run(async () => { if (!(await unlock())) setError(`${faceId.label} didn't work. Try again, or sign in with a code.`); });
  const useCodeInstead = () => run(async () => { if (locked) await signOut(); setStep("email"); });

  const firstName = locked && session.me ? session.me.name.split(" ")[0] : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: LOOK.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 28, paddingTop: APP === "tws" ? 0 : 40, paddingBottom: 32, gap: 22 }} keyboardShouldPersistTaps="handled"
          style={LOOK.edge ? { borderTopWidth: 8, borderTopColor: LOOK.edge } : undefined}>
          {APP === "tws" ? (
            <View style={{ gap: 14, paddingTop: 48 }}>
              <Image source={require("../../assets/tws-logo.png")} style={{ width: 200, height: 82 }} contentFit="contain" accessibilityLabel="TWS" />
              <View>
                <Text style={{ color: LOOK.text, fontSize: 30, fontWeight: "800" }}>TWS Hub</Text>
                <Text style={{ color: LOOK.soft, fontSize: 15, marginTop: 6 }}>Builds, pieces and the workshop, on your phone.</Text>
              </View>
            </View>
          ) : (
            <>
              <View style={{ backgroundColor: "#FFFFFF", padding: 12 }}>
                <Image source={require("../../assets/psg-logo.png")} style={{ width: "100%", aspectRatio: 2456 / 1511 }} contentFit="contain" accessibilityLabel="Production Solutions Group" />
              </View>
              <View>
                <Text style={{ color: LOOK.soft, fontSize: 13, fontWeight: "700", letterSpacing: 4.4 }}>PSG HUB</Text>
                <Text style={{ color: LOOK.text, fontSize: 32, lineHeight: 36, fontWeight: "800", marginTop: 6 }}>{firstName ? `Welcome back, ${firstName}` : "Welcome back"}</Text>
              </View>
            </>
          )}

          <View style={{ flex: 1, minHeight: 12 }} />

          {step === "start" && (
            <View style={{ gap: 12 }}>
              {locked && (
                <BigButton label={`Sign in with ${faceId.label}`} icon={faceId.label.includes("Face") ? "smile" : "lock"} onPress={useFace} busy={busy} />
              )}
              {locked ? (
                <LinkButton label="Email me a sign-in code" onPress={useCodeInstead} />
              ) : (
                <BigButton label="Email me a sign-in code" icon="mail" onPress={() => setStep("email")} />
              )}
              <Text style={{ color: LOOK.soft, fontSize: 13, textAlign: "center" }}>
                {locked ? "You stay signed in on this phone." : APP === "tws" ? `Next time, ${faceId.label}. Freelancers on a build sign in here too.` : `You stay signed in on this phone. Next time, ${faceId.label}.`}
              </Text>
            </View>
          )}

          {step === "email" && (
            <View style={{ gap: 12 }}>
              <Text style={{ color: LOOK.soft, fontSize: 13, fontWeight: "700" }}>Your email (the one you use for the Hub)</Text>
              <TextInput value={email} onChangeText={setEmail} autoFocus autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username"
                returnKeyType="send" onSubmitEditing={sendCode} accessibilityLabel="Email" placeholder="name@example.com" placeholderTextColor="#8A90A8"
                style={{ backgroundColor: "#FFFFFF", color: "#000C3B", minHeight: 50, paddingHorizontal: 12, fontSize: 16, borderRadius: 4 }} />
              <BigButton label="Email me a sign-in code" icon="mail" onPress={sendCode} busy={busy} />
              <LinkButton label="Back" onPress={() => { setStep("start"); setError(null); }} />
            </View>
          )}

          {step === "code" && (
            <View style={{ gap: 12 }}>
              {note && <Text style={{ color: LOOK.soft, fontSize: 14, lineHeight: 20 }}>{note}</Text>}
              <TextInput value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
                returnKeyType="done" onSubmitEditing={checkCode} accessibilityLabel="Sign-in code" placeholder="6 figures" placeholderTextColor="#8A90A8" maxLength={6}
                style={{ backgroundColor: "#FFFFFF", color: "#000C3B", minHeight: 56, paddingHorizontal: 12, fontSize: 26, letterSpacing: 8, fontWeight: "700", borderRadius: 4, textAlign: "center" }} />
              {needApp && (
                <>
                  <Text style={{ color: LOOK.soft, fontSize: 14, lineHeight: 20 }}>Now the code from your authenticator app (or a recovery code).</Text>
                  <TextInput value={appCode} onChangeText={(v) => setAppCode(v.slice(0, 12))} autoFocus keyboardType="default" autoCapitalize="none" autoCorrect={false}
                    returnKeyType="done" onSubmitEditing={checkCode} accessibilityLabel="Authenticator code" placeholder="Authenticator code" placeholderTextColor="#8A90A8"
                    style={{ backgroundColor: "#FFFFFF", color: "#000C3B", minHeight: 56, paddingHorizontal: 12, fontSize: 22, letterSpacing: 4, fontWeight: "700", borderRadius: 4, textAlign: "center" }} />
                </>
              )}
              <BigButton label="Sign in" icon="log-in" onPress={checkCode} busy={busy} disabled={code.length !== 6 || (needApp && !appCode.trim())} />
              <LinkButton label="Send a new code" onPress={sendCode} />
              <LinkButton label="Use a different email" onPress={() => { setStep("email"); setError(null); }} />
            </View>
          )}

          {error && <Text accessibilityLiveRegion="polite" style={{ color: "#FFD2CC", fontSize: 14, textAlign: "center" }}>{error}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function BigButton({ label, icon, onPress, busy, disabled }: { label: string; icon: keyof typeof Feather.glyphMap; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={busy || disabled} accessibilityRole="button"
      style={({ pressed }) => ({ backgroundColor: LOOK.accent, minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, opacity: disabled ? 0.5 : pressed || busy ? 0.8 : 1 })}>
      <Feather name={icon} size={22} color={LOOK.onAccent} />
      <Text style={{ color: LOOK.onAccent, fontWeight: "800", fontSize: 17 }}>{busy ? "One moment…" : label}</Text>
    </Pressable>
  );
}

function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: LOOK.text, fontWeight: "700", fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}
