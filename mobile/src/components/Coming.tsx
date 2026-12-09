import { Card, H2, T } from "./ui";

/** A tab whose screens come in a later stage of the build (docs/APP_PLAN.md). */
export function Coming({ title, items, stage }: { title: string; items: string[]; stage: string }) {
  return (
    <Card>
      <H2>{title}</H2>
      {items.map((i) => <T key={i} muted>• {i}</T>)}
      <T small muted>Coming in {stage}. For now, use the Hub website for these.</T>
    </Card>
  );
}
