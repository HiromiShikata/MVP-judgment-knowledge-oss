export type AuditLogEntry = {
  id: string;
  tenantId: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  occurredAt: Date;
  ipAddress: string | null;
};

export const auditLogTargetKinds = [
  "user",
  "role",
  "organization",
  "document",
] as const;

export type AuditLogTargetKind = (typeof auditLogTargetKinds)[number];

export const isAuditLogTargetKind = (
  value: string,
): value is AuditLogTargetKind =>
  auditLogTargetKinds.some((kind) => kind === value);

export type AuditLogTargetName = {
  id: string;
  name: string;
};

export type AuditLogEntryWithTargetName = AuditLogEntry & {
  targetName: string | null;
};
