import { BackHeader, Body, Card, Divider, Row, SavedLine, T } from "@/components/ui";
import { useSaved } from "@/lib/session";
import type { CrewDetails } from "@/lib/meTypes";

export default function Details() {
  const d = useSaved<CrewDetails>("me-details", "/api/crew-app/me");
  const c = d.data;
  return (
    <>
      <BackHeader title="Contact details" />
      <Body refreshing={d.loading && !!c} onRefresh={d.refresh}>
        <SavedLine online={d.online} savedAt={d.savedAt} error={d.error} />
        <Card>
          <Row title="Name" sub={c?.name ?? "…"} />
          <Divider />
          <Row title="Email" sub={c?.email ?? "None"} />
          <Divider />
          <Row title="Phone" sub={c?.phone ?? "None"} />
          <Divider />
          <Row title="What you do" sub={c?.discipline ?? "Not set"} />
        </Card>
        <T small muted>Something wrong? Tell the office and they&apos;ll change it in the Hub.</T>
      </Body>
    </>
  );
}
