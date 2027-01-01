import { DocumentSourceLink } from "./documentSourceLink";
import { Card } from "./ui";

export { isWebSourceUrl } from "./documentSourceLink";

export function DocumentDetailHeader({
  title,
  url,
}: {
  title: string;
  url: string | null;
}) {
  return (
    <Card>
      <h2>{title}</h2>
      <DocumentSourceLink url={url} />
    </Card>
  );
}
