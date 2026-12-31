import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AccessDeniedNotice } from "./accessDenied";

it("explains access denial in Japanese", () => {
  expect(renderToStaticMarkup(<AccessDeniedNotice />)).toContain(
    "この画面を開く権限がありません",
  );
});
