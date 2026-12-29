import { useEffect, useState } from "react";

let productNameRequest: Promise<string> | null = null;

export const loadProductName = (): Promise<string> => {
  productNameRequest ??= fetch("/api/public/product")
    .then((response) => response.json() as Promise<{ productName: string }>)
    .then((body) => body.productName);
  return productNameRequest;
};

export const useProductName = (): string => {
  const [productName, setProductName] = useState("");
  useEffect(() => {
    void loadProductName().then(setProductName);
  }, []);
  return productName;
};
