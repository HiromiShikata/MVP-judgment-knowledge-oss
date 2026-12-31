import { Card } from "./ui";

export const isHttpsSourceUrl = (url: string | null): url is string =>
  url !== null && url.startsWith("https://");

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
      {isHttpsSourceUrl(url) && (
        <a className="link" href={url}>
          原文を開く
        </a>
      )}
    </Card>
  );
}
