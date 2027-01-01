import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LoginAlternatives, LoginLinks } from "./loginOptions";

const google = <a href="/api/auth/google/start">Google でログイン</a>;
const render = (node: ReactNode) =>
  renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

describe("login options with the paid features off", () => {
  it("shows no divider, SSO form or password reset link without Google login", () => {
    const alternatives = render(
      <LoginAlternatives googleLogin={null} paidFeaturesOn={false} />,
    );
    const links = render(<LoginLinks paidFeaturesOn={false} />);
    expect(alternatives).toBe("");
    expect(links).not.toContain("パスワードを忘れた場合");
    expect(links).not.toContain("新規登録");
  });

  it("shows the divider above the password form when Google login is configured", () => {
    const alternatives = render(
      <LoginAlternatives googleLogin={google} paidFeaturesOn={false} />,
    );
    expect(alternatives).toContain("Google でログイン");
    expect(alternatives).toContain("または");
    expect(alternatives).not.toContain("会社のアカウントでログイン");
  });
});

describe("login options with the paid features on", () => {
  it("shows the SSO form, the divider and the password reset and sign-up links", () => {
    const alternatives = render(
      <LoginAlternatives googleLogin={null} paidFeaturesOn={true} />,
    );
    const links = render(<LoginLinks paidFeaturesOn={true} />);
    expect(alternatives).toContain("会社のアカウントでログイン");
    expect(alternatives).toContain("シングルサインオンへ進む");
    expect(alternatives).toContain("または");
    expect(links).toContain("パスワードを忘れた場合");
    expect(links).toContain("新規登録");
  });
});
