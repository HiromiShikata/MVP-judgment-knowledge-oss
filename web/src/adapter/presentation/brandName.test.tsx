import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useBrandName } from "./brandName";

const product = vi.hoisted(() => ({
  productName: "",
  paidSaasEnabled: null as boolean | null,
}));

vi.mock("./productName", () => ({
  useProductName: () => product.productName,
  usePaidSaasEnabled: () => product.paidSaasEnabled,
}));

const BrandName = () => <span>{useBrandName()}</span>;

const renderBrandName = (): string =>
  renderToStaticMarkup(<BrandName />)
    .replace("<span>", "")
    .replace("</span>", "");

describe("brand name shown on the login page and the header", () => {
  it("shows the configured product name only when the paid features setting is on and the name has loaded, and the fixed name when it is off", () => {
    const cases: {
      paidSaasEnabled: boolean | null;
      productName: string;
      expected: string;
    }[] = [
      { paidSaasEnabled: null, productName: "", expected: "" },
      { paidSaasEnabled: null, productName: "社内ナレッジ", expected: "" },
      { paidSaasEnabled: true, productName: "", expected: "" },
      {
        paidSaasEnabled: true,
        productName: "社内ナレッジ",
        expected: "社内ナレッジ",
      },
      {
        paidSaasEnabled: false,
        productName: "",
        expected: "設計判断ライブラリ",
      },
      {
        paidSaasEnabled: false,
        productName: "社内ナレッジ",
        expected: "設計判断ライブラリ",
      },
    ];
    for (const { paidSaasEnabled, productName, expected } of cases) {
      product.paidSaasEnabled = paidSaasEnabled;
      product.productName = productName;
      expect(
        renderBrandName(),
        `${String(paidSaasEnabled)} / ${productName}`,
      ).toBe(expected);
    }
  });
});
