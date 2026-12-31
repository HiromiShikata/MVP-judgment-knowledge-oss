import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { DocumentExtractionControl } from "./documentExtractionControl";

describe("DocumentExtractionControl retry button", () => {
  it.each([
    {
      name: "registered document starts the first extraction",
      props: { status: "registered" },
      button: "判断を抽出",
    },
    {
      name: "failed document retries after failure",
      props: { status: "failed" },
      button: "再度抽出",
    },
    {
      name: "extracting document past the stale limit restarts",
      props: { status: "extracting", stale: true },
      button: "再度抽出",
    },
    {
      name: "review document with no judgment restarts",
      props: { status: "review", emptyReview: true },
      button: "再度抽出",
    },
    {
      name: "recent extracting document shows no button",
      props: { status: "extracting", stale: false },
      button: null,
    },
    {
      name: "review document with judgments shows no button",
      props: { status: "review", emptyReview: false },
      button: null,
    },
    {
      name: "confirmed document shows no button",
      props: { status: "extracted" },
      button: null,
    },
  ])("$name", ({ props, button }) => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <DocumentExtractionControl
          documentId="document-1"
          pending={false}
          onExtract={() => {}}
          {...props}
        />
      </MemoryRouter>,
    );
    const buttonLabels = [...markup.matchAll(/<button[^>]*>([^<]*)<\/button>/g)]
      .map((match) => match[1])
      .filter((label) => label === "判断を抽出" || label === "再度抽出");
    expect(buttonLabels).toEqual(button === null ? [] : [button]);
  });
});
