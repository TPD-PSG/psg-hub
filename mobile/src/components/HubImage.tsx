import { useEffect, useState } from "react";
import { Image } from "expo-image";
import { apiBase, getToken } from "@/lib/api";

/** A picture served by the Hub (a sample, a build photo), fetched as the signed-in person. */
export function HubImage({ path, size = 96 }: { path: string; size?: number }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => { let live = true; getToken().then((t) => { if (live) setToken(t); }); return () => { live = false; }; }, []);
  if (!token) return null;
  return <Image source={{ uri: `${apiBase()}${path}`, headers: { Authorization: `Bearer ${token}` } }} style={{ width: size, height: size, borderRadius: 8 }} contentFit="cover" />;
}
