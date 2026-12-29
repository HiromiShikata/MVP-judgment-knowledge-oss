import type {
  AppDependencies,
  PermissionCode,
} from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";

const permissions: [PermissionCode, string, string][] = [
  ["viewJudgmentCases", "判断の事例の閲覧", "viewable"],
  ["viewJudgmentCriteria", "判断軸の閲覧", "viewable"],
  ["consult", "相談", "viewable"],
  ["recordJudgment", "判断の記録", "viewable"],
  ["registerDocuments", "資料の登録", "tenant"],
  ["manageUsers", "利用者の発行と変更", "tenant"],
  ["manageOrganizations", "組織の取り込みと変更", "tenant"],
  ["manageTenantSettings", "テナントの設定", "tenant"],
  ["manageTenants", "テナントの管理", "all"],
  ["manageSubscription", "契約の管理", "tenant"],
  ["viewAuditLog", "監査ログの閲覧", "tenant"],
  ["exportTenantData", "データのエクスポート", "tenant"],
];
const paidPermissionCodes: PermissionCode[] = [
  "manageSubscription",
  "viewAuditLog",
  "exportTenantData",
];
export const availablePermissions = (
  paidSaasEnabled: boolean,
): [PermissionCode, string, string][] =>
  permissions.filter(
    ([code]) => paidSaasEnabled || !paidPermissionCodes.includes(code),
  );
export const permissionList = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageUsers");
  return availablePermissions(dependencies.paidSaas.enabled).map(
    ([code, label, scope]) => ({ code, label, scope }),
  );
};
export const ownerPermissions = (): PermissionCode[] => [
  ...permissions.slice(0, 8).map(([code]) => code),
  "manageSubscription",
  "viewAuditLog",
  "exportTenantData",
];
