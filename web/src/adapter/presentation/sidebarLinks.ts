export type SidebarAccess = {
  isSuperAdmin: boolean;
  permissions: string[];
};

export type SidebarLink = readonly [path: string, label: string];

export type SidebarGroup = {
  title: string;
  links: readonly SidebarLink[];
};

export const baseSidebarGroups: readonly SidebarGroup[] = [
  { title: "ホーム", links: [["/", "ダッシュボード"]] },
  {
    title: "相談",
    links: [
      ["/consultations/new", "相談"],
      ["/consultations", "相談の履歴"],
    ],
  },
  {
    title: "知識",
    links: [
      ["/judgment-cases", "判断の事例"],
      ["/judgment-criteria", "判断軸"],
      ["/documents", "資料"],
    ],
  },
  {
    title: "管理",
    links: [
      ["/users", "利用者"],
      ["/organizations", "組織"],
      ["/roles", "ロール"],
      ["/settings", "設定"],
    ],
  },
  { title: "運営", links: [["/tenants", "テナント"]] },
  {
    title: "アカウント",
    links: [["/account-security", "セキュリティ"]],
  },
];

export const paidSaasSidebarGroup: SidebarGroup = {
  title: "有料サービス",
  links: [
    ["/subscription", "契約"],
    ["/usage", "利用量"],
    ["/tenant-export", "データの書き出し"],
    ["/sso-settings", "シングルサインオン"],
    ["/audit-log", "監査ログ"],
  ],
};

const requiredPermission: Record<string, string> = {
  "/consultations/new": "consult",
  "/consultations": "consult",
  "/judgment-cases": "viewJudgmentCases",
  "/judgment-criteria": "viewJudgmentCriteria",
  "/documents": "registerDocuments",
  "/users": "manageUsers",
  "/organizations": "manageOrganizations",
  "/roles": "manageUsers",
  "/settings": "manageTenantSettings",
  "/tenants": "manageTenants",
  "/subscription": "manageSubscription",
  "/usage": "manageSubscription",
  "/tenant-export": "exportTenantData",
  "/sso-settings": "manageTenantSettings",
  "/audit-log": "viewAuditLog",
};

const signedInOnlyPaths = new Set(["/account-security"]);

export const canSeeSidebarLink = (
  path: string,
  access: SidebarAccess | null,
): boolean => {
  if (path === "/") return true;
  if (signedInOnlyPaths.has(path)) return access !== null;
  if (access === null) return false;
  if (access.isSuperAdmin) return true;
  const permission = requiredPermission[path];
  return permission !== undefined && access.permissions.includes(permission);
};

export const visibleSidebarGroups = (
  paidSaasEnabled: boolean,
  access: SidebarAccess | null,
): { title: string; links: SidebarLink[] }[] =>
  (paidSaasEnabled
    ? [...baseSidebarGroups, paidSaasSidebarGroup]
    : baseSidebarGroups
  )
    .map((group) => ({
      title: group.title,
      links: group.links.filter(([path]) => canSeeSidebarLink(path, access)),
    }))
    .filter((group) => group.links.length > 0);
