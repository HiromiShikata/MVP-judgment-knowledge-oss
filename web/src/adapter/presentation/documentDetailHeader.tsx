import { Card } from "./ui";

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
      {url?.startsWith("https://") && (
        <a className="link" href={url}>
          原文を開く
        </a>
      )}
    </Card>
  );
}
