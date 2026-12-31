import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DocumentDetailHeader, isHttpsSourceUrl } from "./documentDetailHeader";

describe("DocumentDetailHeader source link", () => {
  it.each([
    { url: "javascript:alert(1)" },
    { url: "data:text/html,<script>alert(1)</script>" },
    { url: "http://example.test/document.pdf" },
  ])("does not render a link for a non-https URL: $url", ({ url }) => {
    const markup = renderToStaticMarkup(
      <DocumentDetailHeader title="Sample document" url={url} />,
    );
    expect(markup).not.toContain("原文を開く");
    expect(markup).not.toContain("href=");
  });

  it("renders a link for an https URL", () => {
    const markup = renderToStaticMarkup(
      <DocumentDetailHeader
        title="Sample document"
        url="https://example.test/document.pdf"
      />,
    );
    expect(markup).toContain('href="https://example.test/document.pdf"');
  });
});

describe("isHttpsSourceUrl", () => {
  it.each([
    { url: null, expected: false },
    { url: "", expected: false },
    { url: "javascript:alert(1)", expected: false },
    { url: "data:text/html,<script>alert(1)</script>", expected: false },
    { url: "http://example.test/document.pdf", expected: false },
    { url: "https://example.test/document.pdf", expected: true },
  ])("returns $expected for $url", ({ url, expected }) => {
    expect(isHttpsSourceUrl(url)).toBe(expected);
  });
});
