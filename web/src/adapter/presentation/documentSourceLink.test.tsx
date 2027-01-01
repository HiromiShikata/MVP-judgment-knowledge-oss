import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

const componentPath = "./documentSourceLink";

describe("DocumentSourceLink", () => {
  it.each(["https://example.test/a", "http://example.test/a"])(
    "renders a source link for %s",
    async (url) => {
      const { DocumentSourceLink } = await import(componentPath);
      const markup = renderToStaticMarkup(<DocumentSourceLink url={url} />);
      expect(markup).toContain(`href="${url}"`);
      expect(markup).toContain("原文を開く");
    },
  );

  it.each([
    "javascript:alert(1)",
    "data:text/html,<b>x</b>",
    "ftp://example.test/a",
    "not a url",
  ])("renders %s as text without a link", async (url) => {
    const { DocumentSourceLink } = await import(componentPath);
    const markup = renderToStaticMarkup(<DocumentSourceLink url={url} />);
    expect(markup).not.toContain("href=");
    expect(markup).toContain(
      url.replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
    );
  });

  it("renders a placeholder for null", async () => {
    const { DocumentSourceLink } = await import(componentPath);
    const markup = renderToStaticMarkup(<DocumentSourceLink url={null} />);
    expect(markup).not.toContain("href=");
    expect(markup).toContain("—");
  });
});
