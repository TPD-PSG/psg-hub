import { Linking, Platform } from "react-native";
import * as Location from "expo-location";
import { File } from "expo-file-system";
import { apiBase } from "./api";
import { toBase64 } from "./outbox";

// Crew and freelancers (stage 3): what the Hub's crew app routes send back, and small helpers the
// screens share. The Hub never sends rates the crew shouldn't see; these only mirror what it sends.

export type Shift = {
  id: number; token: string; status: string; statusLabel: string; answer: string | null; job: string; role: string; chief: boolean;
  first: string | null; last: string | null; days: string[]; where: string | null; cancelled: boolean; canAnswer: boolean; message: string;
};
export type Offer = { link: string; status: string; role: string; date: string; callTime: string | null; for: string | null };
export type ShiftList = { name: string; type: string; shifts: Shift[]; offers: Offer[] };

export type Clock = { date: string; call: string | null; earliest: string | null; inTime: string | null; outTime: string | null; noLocation: boolean; canIn: boolean; canOut: boolean; wait: string | null; briefing?: string | null; waiting?: boolean };
export type Job = {
  id: number; token: string; status: string; statusLabel: string; answer: string | null; reply: string | null;
  past: boolean; cancelled: boolean; message: string; canAnswer: boolean; canWithdraw: boolean; hasPack: boolean;
  clock: Clock | null;
  job: {
    role: string; name: string; first: string | null; last: string | null; days: string[]; where: string | null;
    wear: string | null; notes: string | null; kit?: { all: string | null; days: string[] }; hotel: string | null; hotelNote: string | null;
    stays?: { hotel: string; checkIn: string; checkOut: string; nights: number }[];
    chief: { name: string; phone: string | null } | null; youAreChief: boolean; hasChief?: boolean;
    pm: { name: string; phone: string | null } | null; company: string; phone: string | null;
    others: { name: string; role: string }[];
  };
};

export type Stay = {
  id: number; pickId: number; job: string; role: string; hotel: string; address: string | null; phone: string | null;
  checkIn: string; checkOut: string; nights: number; ref: string | null; breakfast: boolean; vanParking: boolean; notes: string | null;
  bookedBy: string | null; others: { name: string; role: string }[];
};

export type Ask = { token: string; job: string; role: string; where: string | null; first: string; last: string; days: number; answered: boolean; sentAt: string };
export type AskView = {
  name: string; canAnswer: boolean; message: string | null; answered: string | null; note: string | null;
  job: { role: string; name: string; where: string | null; company: string; days: { id: string; line: string; free: boolean | null }[] };
};
export type OfferView = {
  status: string; reply: string | null; canAnswer: boolean; message: string;
  job: { role: string; for: string | null; date: string; days: string[] | null; time: string | null; location: string | null; notes: string | null; pay: string | null; company: string; phone: string | null };
};

export const money = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const money2 = (n: number) => "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "Wed 9 Dec" from YYYY-MM-DD, whatever the phone's timezone. */
export const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const span = (a: string | null, b: string | null) => (!a ? "Dates to follow" : !b || a === b ? day(a) : `${day(a)} to ${day(b)}`);
export const todayIso = () => new Date().toISOString().slice(0, 10);
export const hhmm = (d = new Date()) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** Where the phone is, for clocking in. If they say no, or it takes too long, they still clock in. */
export async function whereNow(): Promise<{ lat: number; lng: number; accuracy: number | null } | { noLocation: true }> {
  if (Platform.OS === "web") return { noLocation: true };
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return { noLocation: true };
    const p = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), 15000)),
    ]);
    if (!p) {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 });
      return last ? { lat: last.coords.latitude, lng: last.coords.longitude, accuracy: last.coords.accuracy ?? null } : { noLocation: true };
    }
    return { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null };
  } catch {
    return { noLocation: true };
  }
}

/** Directions in the phone's maps app. */
export const openMaps = (place: string) => {
  const q = encodeURIComponent(place);
  Linking.openURL(Platform.OS === "ios" ? `http://maps.apple.com/?daddr=${q}` : `https://www.google.com/maps/dir/?api=1&destination=${q}`).catch(() => null);
};
export const callNumber = (phone: string) => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, "")}`).catch(() => null);

/** A Hub page in the phone's browser (the info pack PDF is made on the booking link's page). */
export const openHub = (path: string) => Linking.openURL(`${apiBase()}${path}`).catch(() => null);

/** A photo or PDF as a data: URL, for the expense routes (they take the receipt in the JSON). */
export async function dataUrl(uri: string, type: string) {
  return `data:${type};base64,${toBase64(await new File(uri).arrayBuffer())}`;
}

/** Accept a booking, or say they can't do it. With no signal it's saved and sent later. */
export async function answerBooking(token: string, answer: "accepted" | "declined", note: string, label: string): Promise<"sent" | "saved"> {
  const { api, isOffline } = await import("./api");
  const { enqueue } = await import("./outbox");
  const json = { answer, note: answer === "declined" ? note : "" };
  try {
    await api(`/api/crew-booking/${token}`, { json });
    return "sent";
  } catch (e) {
    if (!isOffline(e)) throw e;
    await enqueue({ label, method: "POST", path: `/api/crew-booking/${token}`, json });
    return "saved";
  }
}

export type Claim = { id: number; kindLabel: string; description: string; shift: string | null; date: string | null; amount: number; status: string; statusLabel: string; note: string | null; receipt: boolean; canRemove: boolean; job: string | null };
export type ExpenseData = { claims: Claim[]; shifts: { pickId: number; job: string; role: string; dates: string[] }[]; mileRate: number };
