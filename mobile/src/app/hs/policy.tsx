import { Fragment, useState } from "react";
import { View } from "react-native";
import { BackHeader, Body, Button, Card, Divider, Empty, ErrorText, H2, Label, SavedLine, T, Toggle } from "@/components/ui";
import { useSaved } from "@/lib/session";
import { errorText } from "@/lib/api";
import { openHubFile, staffDo } from "@/lib/staff";
import { HS_KEY, dmy, type MyHs, type PolicyView } from "@/lib/hs";

// The group H&S policy in force (stage 7i), from My H&S: the statement, the general policy, who does what
// and the arrangements, or the signed document, then "I've read it". A newer version asks again.
export default function PolicyScreen() {
  const s = useSaved<PolicyView>("hs-policy", "/api/hs/policy");
  const mine = useSaved<MyHs>(HS_KEY, null);
  const x = s.data;
  const [read, setRead] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (!x) return (<><BackHeader title="H&S policy" /><Body><Card>{s.error ? <ErrorText>{s.error}</ErrorText> : <Empty>Loading…</Empty>}</Card></Body></>);
  const v = x.current;
  if (!v) return (<><BackHeader title="H&S policy" /><Body><Card><Empty>There&apos;s no policy in force yet.</Empty></Card></Body></>);

  const open = async () => {
    setBusy("file"); setError(null);
    try { await openHubFile(`/api/hs/policy/versions/${v.id}/file`, `policy-${v.id}`, v.fileName ?? "policy.pdf"); setRead(true); }
    catch (e) { setError(e instanceof Error ? e.message : "That didn't open."); }
    setBusy(null);
  };
  const sign = async () => {
    setBusy("sign"); setError(null);
    try {
      const r = await staffDo("/api/hs/policy/read", "POST", { versionId: v.id, confirm: true }, `Signed the H&S policy (version ${v.number})`);
      s.set({ ...x, me: { ...x.me, readAt: new Date().toISOString() } });
      if (mine.data) mine.set({ ...mine.data, toSign: mine.data.toSign.map((t) => (t.key === `policy${v.id}` ? { ...t, status: "signed" } : t)) });
      setNote(r === "saved" ? "Saved: it sends when you have signal." : null);
    } catch (e) { setError(errorText(e)); }
    setBusy(null);
  };
  const parts: [string, string | null][] = [["Statement of intent", v.statement], ["General policy", v.generalPolicy], ["Arrangements", v.arrangementsText]];

  return (
    <>
      <BackHeader title="H&S policy" />
      <Body refreshing={s.loading} onRefresh={s.refresh}>
        <SavedLine online={s.online} savedAt={s.savedAt} error={s.error} />
        <Card>
          <H2>{`Group H&S policy, version ${v.number}`}</H2>
          <T muted>{[v.issuedAt ? `Issued ${dmy(v.issuedAt)}` : null, v.signedName ? `signed by ${v.signedName}${v.signedRole ? `, ${v.signedRole}` : ""}` : null].filter(Boolean).join(", ")}</T>
          {v.reviewDue ? <T small muted>{`Review due ${dmy(v.reviewDue)}`}</T> : null}
          {v.fileName && <Button kind="secondary" icon="file-text" label={busy === "file" ? "Opening…" : "Open the signed policy"} onPress={open} />}
        </Card>
        {parts.filter(([, t]) => t && t.trim()).map(([h, t]) => (
          <Fragment key={h}><Label>{h}</Label><Card><T>{t}</T></Card></Fragment>
        ))}
        {v.snapshot && v.snapshot.roles.length > 0 && (<>
          <Label>Who does what</Label>
          <Card>
            {v.snapshot.roles.map((r, i) => (
              <View key={`${r.title}-${i}`}>
                {i > 0 && <Divider />}
                <T bold>{r.title}</T>
                <T>{r.who || "—"}</T>
                {r.covers ? <T small muted>{r.covers}</T> : null}
              </View>
            ))}
          </Card>
        </>)}
        <Label>Read and sign</Label>
        <Card>
          {x.me.readAt ? <T bold>{`You signed this version on ${dmy(x.me.readAt)}. Thank you.`}</T> : (<>
            <Toggle label="I've read the H&S policy and I'll follow it" value={read} onChange={setRead} />
            <Button icon="check" label="Sign" disabled={!read} busy={busy === "sign"} onPress={sign} />
          </>)}
          {note && <T small muted>{note}</T>}
          {error && <ErrorText>{error}</ErrorText>}
        </Card>
      </Body>
    </>
  );
}
