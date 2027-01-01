import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "./auditLogRecord.js";

export type OidcConnectionChangeInput = {
  tenantId: string;
  actorUserId: string;
  actorEmail: string;
  change: "saved" | "deleted";
  ipAddress: string | null;
};

export const auditOidcConnectionChange = async (
  dependencies: AppDependencies,
  input: OidcConnectionChangeInput,
): Promise<void> =>
  auditLogRecord(dependencies, {
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorEmail: input.actorEmail,
    action:
      input.change === "saved"
        ? "oidcConnectionSaved"
        : "oidcConnectionDeleted",
    targetType: "tenantOidcConnection",
    targetId: input.tenantId,
    ipAddress: input.ipAddress,
  });
