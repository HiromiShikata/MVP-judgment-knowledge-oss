import { describe, expect, it } from "vitest";
import { paymentRequiredReason } from "./apiFailure";
import { responseResult, textResult } from "./formResult";

describe("responseResult", () => {
  it.each([
    {
      name: "a 402 answer from a save or create form is shown as the payment notice",
      response: { status: 402, message: paymentRequiredReason },
      text: undefined,
      expected: {
        kind: "failure",
        failure: { status: 402, message: paymentRequiredReason },
      },
    },
    {
      name: "a 402 answer keeps the payment notice even when the form has its own text",
      response: { status: 402, message: paymentRequiredReason },
      text: "会社の利用者の上限に達しています",
      expected: {
        kind: "failure",
        failure: { status: 402, message: paymentRequiredReason },
      },
    },
    {
      name: "another failure is shown as the server message text",
      response: { status: 400, message: "名前が空です" },
      text: undefined,
      expected: { kind: "text", text: "名前が空です" },
    },
    {
      name: "a success is shown as the server message text",
      response: { status: 200, message: "保存しました" },
      text: undefined,
      expected: { kind: "text", text: "保存しました" },
    },
    {
      name: "a failure with the form's own text shows that text",
      response: { status: 403, message: "権限がありません" },
      text: "この操作は行えません",
      expected: { kind: "text", text: "この操作は行えません" },
    },
  ])("$name", ({ response, text, expected }) => {
    expect(responseResult(response, text)).toEqual(expected);
  });

  it("gives plain text for a text-only notice", () => {
    expect(textResult("登録に失敗しました")).toEqual({
      kind: "text",
      text: "登録に失敗しました",
    });
  });
});
