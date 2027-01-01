import { Card } from "../../../../adapter/presentation/ui";
import {
  type MarkdownBlock,
  parseMarkdownBlocks,
  withoutLeadingTitle,
} from "./markdownBlocks";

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
  return (
    <p key={index} className="legal-paragraph">
      {block.text}
    </p>
  );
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
  const blocks = withoutLeadingTitle(parseMarkdownBlocks(bodyMarkdown), title);
  return (
    <Card className="legal-document">
      <h1 className="page-title">{title}</h1>
      <p className="muted">版 {version}</p>
      {blocks.map(renderBlock)}
    </Card>
  );
}
