import type { Meta, StoryObj } from "@storybook/react";
import { AlertCircle } from "lucide-react";
import { MemoryRouter } from "react-router-dom";
import {
  ApiState,
  AttachmentList,
  CsvAttachment,
  CsvImport,
  DocumentDialog,
  GoogleLoginButton,
  HistoryAttachments,
  JudgmentRecordForm,
  JudgmentRecordNoMembershipNotice,
  LineChart,
  ListTable,
  LoginPage,
  Metric,
  OrganizationForm,
  RolePermissionForm,
  Search,
  SimilarJudgmentCaseCard,
  State,
  UserForm,
} from "./screens";

const meta = {
  title: "Presentational Components",
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const attachment = {
  id: "attachment-build-minutes-before",
  kind: "csv" as const,
  fileName: "build-minutes-before.csv",
  mediaType: "text/csv",
  byteSize: 219,
  url: "/api/attachments/attachment-build-minutes-before",
};
const rows = [
  ["週の開始日", "push のビルド時間(分)", "pull request のビルド時間(分)"],
  ["2026-11-02", "33.95", "18.75"],
  ["2026-11-09", "50.42", "34.07"],
];
export const SearchField: Story = { render: () => <Search value="判断軸" /> };
export const GoogleLogin: Story = { render: () => <GoogleLoginButton /> };
export const LoginSsoError: Story = {
  render: () => <LoginPage errorCode="sso" />,
};
export const Table: Story = {
  render: () => (
    <ListTable
      headers={["組織", "事例数(件)"]}
      rows={[["sample-diagram-tool", "24"]]}
    />
  ),
};
export const MetricCard: Story = {
  render: () => (
    <Metric
      label="判断の事例"
      value="24"
      to="/judgment-cases"
      Icon={AlertCircle}
    />
  ),
};
export const LineChartModel: Story = {
  render: () => <LineChart rows={rows} />,
};
export const SimilarCase: Story = {
  render: () => (
    <MemoryRouter>
      <SimilarJudgmentCaseCard
        item={{
          id: "case-7",
          situation:
            "push と pull request の両方で同じ変更をビルドし、feature branch の検証作業が重複していた。",
          decision:
            "push 側の build 起動先を main に限定し、feature branch は pull request workflow で検証する。",
          reason:
            "feature branch は別の検証経路で確認できるため、同一変更の重複ビルドを避けるため。",
          similarity: "検証経路を保って起動条件を絞る点が同じ。",
          decidedOn: "2026-12-05",
          deciders: [
            { name: "管理者", organizationName: "sample-task-viewer-app" },
          ],
          criteria: [{ id: "criterion-efficiency", name: "影響範囲" }],
          citation: {
            documentId: "document-7",
            documentTitle: "CI build policy",
            page: 1,
            quote:
              "Feature branches are validated by the pull request workflow.",
            url: "https://example.com/kakuu-kobo/sample-task-viewer-app/pull/490",
          },
          createdAt: "2026-12-05",
        }}
      />
    </MemoryRouter>
  ),
};
export const CsvFile: Story = {
  render: () => <CsvAttachment attachment={attachment} rows={rows} />,
};
export const AttachmentFiles: Story = {
  render: () => (
    <AttachmentList
      attachments={[attachment]}
      rowsById={{ [attachment.id]: rows }}
    />
  ),
};
export const HistoryFile: Story = {
  render: () => (
    <HistoryAttachments
      attachments={[attachment]}
      rowsById={{ [attachment.id]: rows }}
    />
  ),
};
export const StateMessage: Story = {
  render: () => (
    <State loading={false} error={null}>
      読み込み完了
    </State>
  ),
};
export const JudgmentRecord: Story = {
  render: () => (
    <JudgmentRecordForm
      organizations={[
        {
          id: "organization-1",
          name: "Organization",
          userCount: 0,
          judgmentCaseCount: 0,
          documentTitles: [],
        },
      ]}
      organizationId="organization-1"
      date="2026-12-30"
      criteria={[{ id: "criterion-1", name: "影響範囲" }]}
      criterionIds={[]}
      newCriterionName=""
      decision=""
      reason=""
      onOrganizationChange={() => undefined}
      onCriterionChange={() => undefined}
      onNewCriterionNameChange={() => undefined}
      onDecisionChange={() => undefined}
      onReasonChange={() => undefined}
      onSubmit={() => undefined}
    />
  ),
};
export const JudgmentRecordNoMembership: Story = {
  render: () => <JudgmentRecordNoMembershipNotice />,
};
export const ApiStateMessage: Story = {
  render: () => (
    <ApiState loading={false} error={null}>
      読み込み完了
    </ApiState>
  ),
};
export const DocumentRegistration: Story = {
  render: () => (
    <DocumentDialog
      onClose={() => undefined}
      reload={() => undefined}
      onSubmit={async () => ({
        ok: true,
        status: 201,
        message: "保存しました",
      })}
    />
  ),
};
export const CsvOrganizationImport: Story = {
  render: () => (
    <CsvImport
      kind="organizations"
      onResult={() => undefined}
      onSubmit={async () => ({ status: 200, message: "取り込みました" })}
    />
  ),
};
export const UserEditor: Story = {
  render: () => (
    <UserForm
      roles={[]}
      organizations={[]}
      onClose={() => undefined}
      onSaved={() => undefined}
      onSubmit={async () => ({
        ok: true,
        status: 200,
        message: "保存しました",
      })}
    />
  ),
};
export const OrganizationEditor: Story = {
  render: () => (
    <OrganizationForm
      onClose={() => undefined}
      onSaved={() => undefined}
      onSubmit={async () => ({
        ok: true,
        status: 200,
        message: "保存しました",
      })}
    />
  ),
};
export const RolePermissions: Story = {
  render: () => (
    <RolePermissionForm
      role={{
        id: "role-custom",
        name: "開発担当",
        kind: "custom",
        permissions: ["consult"],
        userCount: 3,
      }}
      paidSaasEnabled={false}
      onSaved={() => undefined}
      onSubmit={async () => ({
        ok: true,
        status: 200,
        message: "保存しました",
      })}
    />
  ),
};
