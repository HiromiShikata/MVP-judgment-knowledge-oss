import type { Meta, StoryObj } from "@storybook/react";
import { TenantExportView } from "./TenantExportView";

const meta = {
  title: "Lifecycle/TenantExportView",
  component: TenantExportView,
} satisfies Meta<typeof TenantExportView>;
export default meta;

const documents = [
  { id: "document-1", title: "判断の事例集 第1版" },
  { id: "document-2", title: "社内規程の抜粋" },
];

export const Default: StoryObj<typeof meta> = {
  args: { documents, deletionDate: "2027-03-31T15:00:00.000Z", loading: false },
};

export const NoDocumentsNoDeletionDate: StoryObj<typeof meta> = {
  args: { documents: [], deletionDate: null, loading: false },
};

export const Loading: StoryObj<typeof meta> = {
  args: { documents: [], deletionDate: null, loading: true },
};

export const Mobile375: StoryObj<typeof meta> = {
  args: { documents, deletionDate: "2027-03-31T15:00:00.000Z", loading: false },
  render: (args) => (
    <div style={{ width: 375 }}>
      <TenantExportView {...args} />
    </div>
  ),
};
