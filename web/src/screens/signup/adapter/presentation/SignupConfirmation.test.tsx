import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { signupPlanFixture } from "../../domain/signupFixtures";
import { SignupConfirmation } from "./SignupConfirmation";

const render = (contactEmail: string | null) =>
  renderToStaticMarkup(
    <SignupConfirmation
      plan={signupPlanFixture}
      contactEmail={contactEmail}
      submitting={false}
      error={null}
      onStart={() => undefined}
    />,
  );

describe("SignupConfirmation", () => {
  it("states that the contract period starts from the completion of the registration at payment", () => {
    expect(render(null)).toContain(
      "支払いの完了で利用登録が完了し、その日から契約期間が始まります。",
    );
  });

  it("states the cancellation method by the name of the contract button", () => {
    expect(render(null)).toContain(
      "契約の画面の「支払いと契約を管理・解約」から、決済サービスの画面で解約できます。",
    );
  });

  it("shows the contact address", () => {
    expect(render("support@example.test")).toContain(
      'href="mailto:support@example.test"',
    );
  });
});
