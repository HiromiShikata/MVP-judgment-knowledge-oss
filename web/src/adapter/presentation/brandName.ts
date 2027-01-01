import { usePaidSaasEnabled, useProductName } from "./productName";

export const useBrandName = (): string => {
  const configuredProductName = useProductName();
  const paidSaasEnabled = usePaidSaasEnabled();
  if (paidSaasEnabled === null) return "";
  return paidSaasEnabled ? configuredProductName : "設計判断ライブラリ";
};
