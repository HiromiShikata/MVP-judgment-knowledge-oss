import { Card } from "../../../../adapter/presentation/ui";
import { type MarkdownBlock, parseMarkdownBlocks } from "./markdownBlocks";

const renderBlock = (block: MarkdownBlock, index: number) => {
  if (block.kind === "heading") {
    if (block.level === 1) return <h1 key={index}>{block.text}</h1>;
    if (block.level === 2) return <h2 key={index}>{block.text}</h2>;
    return <h3 key={index}>{block.text}</h3>;
  }
  if (block.kind === "list")
    return (
      <ul key={index}>
        {block.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  return <p key={index}>{block.text}</p>;
};

export function LegalDocumentView({
  title,
  version,
  bodyMarkdown,
}: {
  title: string;
  version: string;
  bodyMarkdown: string;
}) {
  return (
    <Card className="legal-document">
      <h1>{title}</h1>
      <p className="muted">版 {version}</p>
      {parseMarkdownBlocks(bodyMarkdown).map(renderBlock)}
    </Card>
  );
}
