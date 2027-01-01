import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TotpEnrollmentPanel } from "./TotpEnrollmentPanel";

const markup = renderToStaticMarkup(
  <TotpEnrollmentPanel
    enrollment={{
      secret: "JBSWY3DPEHPK3PXP",
      otpauthUrl:
        "otpauth://totp/Example:user@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Example",
    }}
    invalid={false}
    onConfirm={() => undefined}
  />,
);

describe("TotpEnrollmentPanel", () => {
  it("shows the QR code, then the secret, then the code field", () => {
    const qr = markup.indexOf('class="totp-qr"');
    const secret = markup.indexOf("JBSWY3DPEHPK3PXP");
    const code = markup.indexOf('name="code"');

    expect(qr).toBeGreaterThan(-1);
    expect(secret).toBeGreaterThan(qr);
    expect(code).toBeGreaterThan(secret);
  });

  it("draws the QR code as an image in the page without a link to an outside service", () => {
    expect(markup).toMatch(/<img[^>]*src="data:image\/gif;base64,/u);
    expect(markup).not.toMatch(/https?:\/\/[^"]*qr/iu);
  });

  it("makes the completion button the primary button", () => {
    expect(markup).toMatch(
      /class="[^"]*\bprimary\b[^"]*"[^>]*>登録を完了する/u,
    );
  });
});
