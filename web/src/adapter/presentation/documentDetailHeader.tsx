import { Card } from "./ui";

export const isWebSourceUrl = (url: string | null): url is string => {
  if (url === null) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

export function DocumentSourceLink({ url }: { url: string | null }) {
  return isWebSourceUrl(url) ? (
    <a className="link" href={url}>
      原文を開く
    </a>
  ) : (
    <>—</>
  );
}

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
      {isWebSourceUrl(url) && (
        <a className="link" href={url}>
          原文を開く
        </a>
      )}
    </Card>
  );
}
