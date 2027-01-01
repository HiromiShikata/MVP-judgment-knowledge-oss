import { BadRequestError } from "../entity/DomainError.js";
import type { AppDependencies, User } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { tenantContractLimitFind } from "./usage/tenantContractLimitFind.js";
import { UsageLimitError } from "./usage/UsageLimitError.js";
export type CsvImportInput = {
  kind: "organizations" | "users";
  content: string;
  ipAddress: string | null;
};
type CsvRow = {
  line: number;
  status: "created" | "updated" | "unchanged" | "error";
  message: string | null;
};
const parse = (line: string): string[] => {
  const values: string[] = [];
  let value = "";
  let quoted = false;
  for (const character of line) {
    if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else value += character;
  }
  values.push(value);
  return values;
};
export const csvImportCreate = async (
  dependencies: AppDependencies,
  token: string,
  input: CsvImportInput,
): Promise<{ rows: CsvRow[] }> => {
  const permission =
    input.kind === "organizations" ? "manageOrganizations" : "manageUsers";
  const { auth, tenantId } = await requireTenantAccess(
    dependencies,
    token,
    permission,
  );
  const lines = input.content
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter(Boolean);
  const header = parse(lines[0] ?? "");
  if (header.length === 0) throw new BadRequestError();
  const rows: CsvRow[] = [];
  const importedOrganizations = new Set<string>();
  for (const [index, line] of lines.slice(1).entries()) {
    const values = parse(line);
    if (input.kind === "organizations") {
      const name = values[header.indexOf("name")] ?? "";
      const existing =
        await dependencies.organizationRepository.findOrganizationByName(
          tenantId,
          name,
        );
      if (existing || importedOrganizations.has(name))
        rows.push({ line: index + 2, status: "unchanged", message: null });
      else {
        importedOrganizations.add(name);
        await dependencies.organizationRepository.saveOrganization({
          id: `org-${crypto.randomUUID()}`,
          tenantId,
          name,
        });
        rows.push({ line: index + 2, status: "created", message: null });
      }
      continue;
    }
    const email = values[header.indexOf("email")] ?? "";
    const name = values[header.indexOf("name")] ?? "";
    const roleNames = (values[header.indexOf("roles")] ?? "")
      .split(";")
      .filter(Boolean);
    const roles = (
      await dependencies.roleRepository.listRoles(tenantId)
    ).filter((role) => roleNames.includes(role.name));
    if (roles.length !== roleNames.length) {
      rows.push({
        line: index + 2,
        status: "error",
        message: `Unknown role ${roleNames.find((roleName) => !roles.some((role) => role.name === roleName)) ?? ""}`,
      });
      continue;
    }
    const organizationNames = (values[header.indexOf("organizations")] ?? "")
      .split(";")
      .filter(Boolean);
    const viewNames = (values[header.indexOf("viewableOrganizations")] ?? "")
      .split(";")
      .filter(Boolean);
    const organizations = (
      await dependencies.organizationRepository.listOrganizations({
        tenantId,
        viewableOrganizationIds: null,
        query: "",
        limit: 1000000,
        offset: 0,
      })
    ).items;
    const selectedOrganizations = organizations.filter((organization) =>
      organizationNames.includes(organization.name),
    );
    const selectedViews = organizations.filter((organization) =>
      viewNames.includes(organization.name),
    );
    const existing = await dependencies.userRepository.findUserByEmail(email);
    if (existing && existing.tenantId !== tenantId) {
      rows.push({
        line: index + 2,
        status: "error",
        message: "Email belongs to another tenant",
      });
      continue;
    }
    if (!existing) {
      const newUser: User = {
        id: `user-${crypto.randomUUID()}`,
        email,
        name,
        passwordHash: "",
        status: "invited",
        tenantId,
        roleIds: roles.map((role) => role.id),
        organizationIds: selectedOrganizations.map(
          (organization) => organization.id,
        ),
        viewableOrganizationIds: selectedViews.map(
          (organization) => organization.id,
        ),
      };
      const contract = await tenantContractLimitFind(dependencies, tenantId);
      if (contract === null)
        await dependencies.userRepository.saveUser(newUser);
      else if (
        !(await dependencies.userRepository.saveUserWithinLimit(
          newUser,
          contract.plan.userLimit,
        ))
      )
        throw new UsageLimitError(
          "user",
          contract.plan.userLimit,
          contract.periodEnd,
        );
      rows.push({ line: index + 2, status: "created", message: null });
      continue;
    }
    const changed =
      existing.name !== name ||
      JSON.stringify(existing.roleIds) !==
        JSON.stringify(roles.map((role) => role.id)) ||
      JSON.stringify(existing.organizationIds) !==
        JSON.stringify(
          selectedOrganizations.map((organization) => organization.id),
        );
    existing.name = name;
    existing.roleIds = roles.map((role) => role.id);
    existing.organizationIds = selectedOrganizations.map(
      (organization) => organization.id,
    );
    existing.viewableOrganizationIds = selectedViews.map(
      (organization) => organization.id,
    );
    await dependencies.userRepository.updateUser(existing);
    rows.push({
      line: index + 2,
      status: changed ? "updated" : "unchanged",
      message: null,
    });
  }
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "csvImported",
    targetType: input.kind === "users" ? "user" : "organization",
    targetId: null,
    ipAddress: input.ipAddress,
  });
  return { rows };
};
