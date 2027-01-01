import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignupVerifyForm } from "./SignupVerifyForm";

const markup = renderToStaticMarkup(
  <SignupVerifyForm
    submitting={false}
    error={null}
    onSubmit={() => undefined}
  />,
);

describe("SignupVerifyForm", () => {
  it("asks for the terms and the privacy policy consent on the name and password screen", () => {
    expect(markup).toContain('name="terms"');
    expect(markup).toContain('name="privacy"');
    expect(markup).toContain('href="/legal/termsOfService"');
    expect(markup).toContain('href="/legal/privacyPolicy"');
  });

  it("keeps the registration button disabled until both consents are checked", () => {
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>登録する<\/button>/u);
  });

  it("makes the registration button the primary button", () => {
    expect(markup).toMatch(/class="[^"]*\bprimary\b[^"]*"[^>]*>登録する/u);
  });
});
