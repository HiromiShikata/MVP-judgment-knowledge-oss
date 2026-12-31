import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  DocumentDetailHeader,
  DocumentSourceLink,
  isWebSourceUrl,
} from "./documentDetailHeader";

const unsafeUrls = [
  "javascript:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "",
];

describe("DocumentDetailHeader source link", () => {
  it.each(unsafeUrls)("renders no link for a non-web URL: %s", (url) => {
    const markup = renderToStaticMarkup(
      <DocumentDetailHeader title="Sample document" url={url} />,
    );
    expect(markup).not.toContain("原文を開く");
    expect(markup).not.toContain("href=");
  });

  it.each([
    "https://example.test/document.pdf",
    "http://example.test/document.pdf",
  ])("renders a link for a web URL: %s", (url) => {
    const markup = renderToStaticMarkup(
      <DocumentDetailHeader title="Sample document" url={url} />,
    );
    expect(markup).toContain(`href="${url}"`);
  });
});

describe("DocumentSourceLink list cell", () => {
  it.each(unsafeUrls.concat(["", null as unknown as string]))(
    "renders the placeholder without a link for %s",
    (url) => {
      const markup = renderToStaticMarkup(<DocumentSourceLink url={url} />);
      expect(markup).not.toContain("href=");
      expect(markup).toContain("—");
    },
  );

  it("renders the source link for a web URL", () => {
    const markup = renderToStaticMarkup(
      <DocumentSourceLink url="https://example.test/document.pdf" />,
    );
    expect(markup).toContain('href="https://example.test/document.pdf"');
  });
});

describe("isWebSourceUrl", () => {
  it.each([
    { url: null, expected: false },
    { url: "javascript:alert(1)", expected: false },
    { url: "data:text/html,<script>alert(1)</script>", expected: false },
    { url: "not a url", expected: false },
    { url: "http://example.test/document.pdf", expected: true },
    { url: "https://example.test/document.pdf", expected: true },
  ])("returns $expected for $url", ({ url, expected }) => {
    expect(isWebSourceUrl(url)).toBe(expected);
  });
});
