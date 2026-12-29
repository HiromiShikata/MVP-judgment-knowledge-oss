import { useEffect, useState } from "react";

type ProductInfo = { productName: string; paidSaasEnabled: boolean };

let productInfoRequest: Promise<ProductInfo> | null = null;

const loadProductInfo = (): Promise<ProductInfo> => {
  productInfoRequest ??= fetch("/api/public/product").then(
    (response) => response.json() as Promise<ProductInfo>,
  );
  return productInfoRequest;
};

export const loadProductName = (): Promise<string> => {
  return loadProductInfo().then((body) => body.productName);
};

export const loadPaidSaasEnabled = (): Promise<boolean> => {
  return loadProductInfo().then((body) => body.paidSaasEnabled);
};

export const useProductName = (): string => {
  const [productName, setProductName] = useState("");
  useEffect(() => {
    void loadProductName().then(setProductName);
  }, []);
  return productName;
};

export const usePaidSaasEnabled = (): boolean | null => {
  const [paidSaasEnabled, setPaidSaasEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    void loadPaidSaasEnabled().then(setPaidSaasEnabled);
  }, []);
  return paidSaasEnabled;
};
