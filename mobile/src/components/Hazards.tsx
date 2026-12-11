import { View } from "react-native";
import { Chip, Divider, T } from "@/components/ui";
import { BAND_LABEL, band, type Bands, type Hazard } from "@/lib/hs";

// A risk assessment's hazards, for reading on a phone (stage 7i): each hazard, who or what it harms, the
// controls, the risk before and after (likelihood × severity, banded as the Hub bands them) and any
// further action. Used by a risk assessment and by a show's H&S pack.
const tone = (b: string) => (b === "high" ? "danger" : b === "medium" ? "warn" : "ok") as "danger" | "warn" | "ok";

export function Hazards({ hazards, bands }: { hazards: Hazard[]; bands: Bands }) {
  if (hazards.length === 0) return <T muted>No hazards written yet.</T>;
  return (
    <View style={{ gap: 10 }}>
      {hazards.map((h, i) => {
        const before = band(h.likelihood, h.severity, bands), after = band(h.revisedLikelihood, h.revisedSeverity, bands);
        return (
          <View key={i} style={{ gap: 4 }}>
            {i > 0 && <View style={{ paddingBottom: 6 }}><Divider /></View>}
            <T bold>{`${i + 1}. ${h.hazard}`}</T>
            {h.effects ? <T small muted>{`Harm: ${h.effects}`}</T> : null}
            <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              {before && <Chip tone={tone(before.band)}>{`Before ${before.score} ${BAND_LABEL[before.band]}`}</Chip>}
              {after && <Chip tone={tone(after.band)}>{`After ${after.score} ${BAND_LABEL[after.band]}`}</Chip>}
            </View>
            {h.controls ? <T>{`Controls: ${h.controls}`}</T> : null}
            {h.furtherAction ? <T small>{`Further action: ${h.furtherAction}${h.actionOwner ? ` (${h.actionOwner})` : ""}`}</T> : null}
          </View>
        );
      })}
    </View>
  );
}
