import { useState } from "react";
import { Image } from "expo-image";
import { BackHeader, Body, Button, Card, Chip, DateField, ErrorText, Field, H2, T } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useSaved } from "@/lib/session";
import { pickPhoto, formWith, type Photo } from "@/lib/photo";
import { dayLabel, fromIso } from "@/lib/format";
import type { Insurance } from "@/lib/meTypes";

export default function InsuranceScreen() {
  const s = useSaved<{ insurance: Insurance }>("me-insurance", "/api/crew-app/me/insurance");
  const ins = s.data?.insurance;
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ provider: "", policyNo: "", coverType: "", expiresAt: "" });
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!photo) { setError("Add a photo of your certificate."); return; }
    setBusy(true); setError(null);
    try {
      const r = await api<{ insurance: Insurance }>("/api/crew-app/me/insurance", { form: formWith(f, photo) });
      s.set({ insurance: r.insurance }); setEditing(false); setPhoto(null);
    } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };

  return (
    <>
      <BackHeader title="Insurance" />
      <Body>
        {!editing && (
          <Card>
            {ins ? (
              <>
                <H2>{ins.provider ?? "Your insurance"}</H2>
                <T muted>{[ins.coverType, ins.policyNo && `Policy ${ins.policyNo}`].filter(Boolean).join(" · ")}</T>
                {ins.expiresAt && <Chip tone={ins.state === "expired" ? "danger" : ins.state === "soon" ? "warn" : "ok"}>{`${ins.state === "expired" ? "Ran out" : "Runs out"} ${dayLabel(fromIso(ins.expiresAt))} ${ins.expiresAt.slice(0, 4)}`}</Chip>}
              </>
            ) : <T muted>{s.data ? "No insurance on file. Freelancers need public liability insurance to be booked." : "Loading…"}</T>}
            <Button label={ins ? "Add the renewed certificate" : "Add your insurance"} onPress={() => setEditing(true)} disabled={!s.online} />
          </Card>
        )}
        {editing && (
          <Card>
            <Field label="Insurer" value={f.provider} onChangeText={(v) => setF({ ...f, provider: v })} />
            <Field label="Policy number" value={f.policyNo} onChangeText={(v) => setF({ ...f, policyNo: v })} autoCapitalize="characters" />
            <Field label="How much it covers" value={f.coverType} onChangeText={(v) => setF({ ...f, coverType: v })} placeholder="e.g. £5 million public liability" />
            <DateField label="Runs out on" value={f.expiresAt} onChange={(v) => setF({ ...f, expiresAt: v })} minimum={new Date()} />
            {photo && <Image source={{ uri: photo.uri }} style={{ width: "100%", height: 180 }} contentFit="contain" accessibilityLabel="Your certificate" />}
            <Button kind="secondary" icon="camera" label={photo ? "Change the photo" : "Photo of the certificate"} onPress={async () => { const p = await pickPhoto(); if (p) setPhoto(p); }} />
            <ErrorText>{error}</ErrorText>
            <Button label="Save" onPress={save} busy={busy} disabled={!f.provider || !f.coverType || !f.expiresAt} />
            <Button kind="secondary" label="Cancel" onPress={() => { setEditing(false); setError(null); }} />
          </Card>
        )}
      </Body>
    </>
  );
}
