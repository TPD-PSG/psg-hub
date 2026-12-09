import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { useSession } from "@/lib/session";
import { theme } from "@/lib/theme";

export default function Start() {
  const { session } = useSession();
  if (session.status === "signedIn") return <Redirect href="/today" />;
  if (session.status === "loading") return <View style={{ flex: 1, backgroundColor: theme.header, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#fff" /></View>;
  return <Redirect href="/sign-in" />;
}
