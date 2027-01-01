import { describe, expect, it } from "vitest";
import { totpQrDataUrl } from "./totpQrDataUrl";

const otpauthUrl =
  "otpauth://totp/Example:user@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Example";

describe("totpQrDataUrl", () => {
  it("returns an image data URL, so the code is drawn in the browser", () => {
    expect(totpQrDataUrl(otpauthUrl)).toMatch(/^data:image\/gif;base64,/u);
  });

  it("draws a different image for a different enrollment URL", () => {
    expect(totpQrDataUrl(otpauthUrl)).not.toBe(
      totpQrDataUrl(otpauthUrl.replace("JBSWY3DPEHPK3PXP", "GEZDGNBVGY3TQOJQ")),
    );
  });

  it("draws the same image for the same enrollment URL", () => {
    expect(totpQrDataUrl(otpauthUrl)).toBe(totpQrDataUrl(otpauthUrl));
  });
});
