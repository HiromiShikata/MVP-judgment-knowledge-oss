export type AuditLogEntryView = {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  targetName: string | null;
  occurredAt: string;
  ipAddress: string | null;
};

export const auditActionLabels = {
  login: "ログイン",
  loginFailed: "ログイン失敗",
  passwordReset: "パスワードの再設定",
  factorEnabled: "二要素認証の有効化",
  factorDisabled: "二要素認証の無効化",
  userCreated: "利用者の発行",
  userUpdated: "利用者の変更",
  roleCreated: "ロールの作成",
  roleUpdated: "ロールの変更",
  roleDeleted: "ロールの削除",
  organizationCreated: "組織の作成",
  organizationUpdated: "組織の変更",
  csvImported: "CSV の取り込み",
  tenantSettingsUpdated: "テナントの設定の変更",
  oidcConnectionSaved: "SSO の設定の保存",
  oidcConnectionDeleted: "SSO の設定の削除",
  termsAgreed: "規約への同意",
  checkoutStarted: "決済の開始",
  portalOpened: "契約の管理画面を開く",
  contractStateChanged: "契約の状態の変更",
  tenantExported: "データの書き出し",
  documentDownloaded: "資料のダウンロード",
} as const satisfies Record<string, string>;

export const auditTargetTypeLabels = {
  user: "利用者",
  organization: "組織",
  role: "ロール",
  tenant: "テナント",
  tenantSubscription: "契約",
  document: "資料",
  termsAgreement: "規約への同意",
  tenantOidcConnection: "SSO の設定",
} as const satisfies Record<string, string>;

export const systemActorLabel = "システム";

export type AuditLogRow = {
  id: string;
  occurredAt: string;
  actionLabel: string;
  actorLabel: string;
  targetLabel: string;
  targetName: string | null;
  targetId: string | null;
  ipAddress: string | null;
};

export const auditLogRowModel = (entry: AuditLogEntryView): AuditLogRow => ({
  id: entry.id,
  occurredAt: entry.occurredAt,
  actionLabel: Object.hasOwn(auditActionLabels, entry.action)
    ? auditActionLabels[entry.action as keyof typeof auditActionLabels]
    : entry.action,
  actorLabel: entry.actorEmail ?? systemActorLabel,
  targetLabel: Object.hasOwn(auditTargetTypeLabels, entry.targetType)
    ? auditTargetTypeLabels[
        entry.targetType as keyof typeof auditTargetTypeLabels
      ]
    : entry.targetType,
  targetName: entry.targetName,
  targetId: entry.targetName === null ? entry.targetId : null,
  ipAddress: entry.ipAddress,
});

export type AuditLogScreenState =
  | { kind: "loading" }
  | { kind: "forbidden" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      rows: AuditLogRow[];
      hasMore: boolean;
      loadingMore: boolean;
      loadMoreError: string | null;
    };

export const AUDIT_LOG_PAGE_SIZE = 50;

export const auditLoadStatus = (
  status: number,
): "forbidden" | "paymentRequired" | "error" => {
  if (status === 403) return "forbidden";
  if (status === 402) return "paymentRequired";
  return "error";
};
