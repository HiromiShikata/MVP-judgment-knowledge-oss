import { describe, expect, it } from "vitest";
import { loginErrorMessage } from "./loginError";

describe("loginErrorMessage", () => {
  it.each([
    {
      code: "password",
      contains: "パスワードが正しくありません",
      excludes: "シングルサインオン",
    },
    {
      code: "sso",
      contains: "シングルサインオン",
      excludes: "パスワード",
    },
    {
      code: "google",
      contains: "Google アカウント",
      excludes: "パスワード",
    },
    {
      code: "unexpected",
      contains: "ログインできませんでした",
      excludes: "パスワード",
    },
  ])(
    "explains the $code failure without the wrong subject",
    ({ code, contains, excludes }) => {
      const message = loginErrorMessage(code);
      expect(message).toContain(contains);
      expect(message).not.toContain(excludes);
    },
  );
});
