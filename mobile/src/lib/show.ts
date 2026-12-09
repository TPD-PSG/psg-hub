import { Paths, File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { api, apiBase, getToken, isOffline } from "./api";
import { enqueue } from "./outbox";

// Phone apps stage 4 (9 Dec 2026): freelancers on a show. Shows the PM has given them, until a week after the
// get-out: venue info, the CDM toolbox talk, H&S documents to read and sign, shared tasks, report an incident.

export type ShowItem = { id: number; name: string; where: string | null; isTour: boolean; first: string | null; last: string | null; endsOn: string | null; toDo: number };
export type Pair = { label: string; value: string };
export type Venue = {
  id: number; name: string; address: string | null; phone: string | null; stageDoor: string | null; stageDoorPhone: string | null;
  access: Pair[]; parking: string | null; technical: Pair[]; emergency: Pair[];
  contacts: { name: string; role: string | null; phone: string | null; email: string | null }[];
  documents: { id: number; name: string; mime: string; kind: string }[];
  stops: { id: number; from: string | null; to: string | null }[]; now: boolean;
};
export type SignDoc = { id: number; name: string; mime: string; version: number; tourStopId: number | null; signedAt: string | null; signedOlder: boolean };
export type ShowTask = { id: number; title: string; description: string | null; status: string; dueDate: string | null; doneByName: string | null; doneAt: string | null; done: boolean };
export type ShowView = {
  id: number; name: string; isTour: boolean; first: string | null; last: string | null; endsOn: string | null;
  pm: string | null; company: string; phone: string | null; venueText: string | null;
  venues: Venue[];
  toolbox: { stopId: number | null; venueName: string | null; signedAt: string | null; history: { venueName: string | null; date: string }[] };
  documents: SignDoc[];
  lists: { id: number; name: string; tasks: ShowTask[] }[];
};

export const showKey = (id: number | string) => `crew-show-${id}`;

/** Send one thing on a show (sign, toolbox talk, tick, incident). With no signal it's kept and sent later. */
export async function showDo(showId: number | string, json: Record<string, unknown>, label: string): Promise<"sent" | "saved"> {
  const path = `/api/crew-app/shows/${showId}`;
  try {
    await api(path, { json });
    return "sent";
  } catch (e) {
    if (!isOffline(e)) throw e;
    await enqueue({ label, method: "POST", path, json });
    return "saved";
  }
}

/**
 * Open one of the show's files (an H&S document or a venue document): downloaded once and kept on the phone,
 * so it opens again with no signal. A new version is a new download.
 */
export async function openShowFile(showId: number | string, kind: "hs" | "venueDoc", id: number, name: string, mime: string, version = 1) {
  const safe = name.replace(/[^\w.-]+/g, "_").slice(-80);
  const file = new File(Paths.cache, `show-${showId}-${kind}-${id}-v${version}-${safe}`);
  if (!file.exists) {
    const token = await getToken();
    let res: Response;
    try {
      res = await fetch(`${apiBase()}/api/crew-app/shows/${showId}/file?${kind}=${id}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    } catch {
      throw new Error("No signal, and this file isn't saved on the phone yet. Open it once when you have signal.");
    }
    if (!res.ok) throw new Error("This file isn't there any more. Ask the PM.");
    file.create({ overwrite: true });
    file.write(new Uint8Array(await res.arrayBuffer()));
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("This phone can't open files from the app.");
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name, UTI: mime === "application/pdf" ? "com.adobe.pdf" : undefined });
}
