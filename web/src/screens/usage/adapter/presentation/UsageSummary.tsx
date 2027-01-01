import { Card } from "../../../../adapter/presentation/ui";
import { type UsageLimitItem, UsageLimitMeter } from "./UsageLimitMeter";

export function UsageSummary({
  periodLabel,
  items,
}: {
  periodLabel: string;
  items: UsageLimitItem[];
}) {
  return (
    <Card className="usage-summary">
      <h2>{periodLabel}</h2>
      {items.length === 0 ? (
        <p>この組織の契約がありません。</p>
      ) : (
        <UsageLimitMeter items={items} />
      )}
    </Card>
  );
}
