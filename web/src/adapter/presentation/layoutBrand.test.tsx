import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { Header } from "./layout";

const product = vi.hoisted(() => ({
  productName: "",
  paidSaasEnabled: null as boolean | null,
}));

vi.mock("./productName", () => ({
  useProductName: () => product.productName,
  usePaidSaasEnabled: () => product.paidSaasEnabled,
}));

const renderBrand = (): string => {
  const markup = renderToStaticMarkup(
    <MemoryRouter>
      <Header
        onMenu={() => {}}
        session={null}
        onTenantChange={() => {}}
        onLogout={() => {}}
      />
    </MemoryRouter>,
  );
  const brand = /<a[^>]*class="brand"[^>]*>([^<]*)<\/a>/.exec(markup);
  expect(brand).not.toBeNull();
  return brand?.[1] ?? "";
};

describe("header brand while the product information is loading", () => {
  it("shows no product name when the paid features setting is on and the name is still loading", () => {
    product.paidSaasEnabled = true;
    product.productName = "";
    expect(renderBrand()).toBe("");
  });

  it("shows no product name while the paid features setting itself is still loading", () => {
    product.paidSaasEnabled = null;
    product.productName = "";
    expect(renderBrand()).toBe("");
  });
});

describe("header brand after the product information has loaded", () => {
  it("shows the configured product name when the paid features setting is on", () => {
    product.paidSaasEnabled = true;
    product.productName = "社内ナレッジ";
    expect(renderBrand()).toBe("社内ナレッジ");
  });
});
