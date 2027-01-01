import qrcode from "qrcode-generator";

export const totpQrDataUrl = (otpauthUrl: string): string => {
  const code = qrcode(0, "M");
  code.addData(otpauthUrl);
  code.make();
  return code.createDataURL(4, 8);
};
