import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SignupRequestForm } from "./SignupRequestForm";

const render = (contactEmail: string | null) =>
  renderToStaticMarkup(
    <SignupRequestForm
      submitting={false}
      sent={false}
      failed={false}
      productName="判断ナレッジ"
      contactEmail={contactEmail}
      onSubmit={() => undefined}
    />,
  );

describe("SignupRequestForm", () => {
  it("shows the contact address on the sign-up screen", () => {
    expect(render("support@example.test")).toContain(
      'href="mailto:support@example.test"',
    );
  });

  it("shows no contact line when no address is configured", () => {
    expect(render(null)).not.toContain("お問い合わせ");
  });

  it("titles the commercial transactions page 特定商取引法に基づく表示", () => {
    expect(render(null)).toContain("特定商取引法に基づく表示");
    expect(render(null)).not.toContain("特定商取引法に基づく表記");
  });

  it("makes the send button the primary button", () => {
    expect(render(null)).toMatch(
      /class="[^"]*\bprimary\b[^"]*"[^>]*>確認メールを送る/u,
    );
  });
});
