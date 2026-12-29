import type { Meta, StoryObj } from "@storybook/react";
import { TotpStatusCard } from "./TotpStatusCard";

const meta = {
  title: "AccountSecurity/TotpStatusCard",
  component: TotpStatusCard,
  args: {
    enabled: false,
    notice: null,
    onStartEnrollment: () => undefined,
  },
} satisfies Meta<typeof TotpStatusCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {};
export const OffAfterDisable: Story = {
  args: { notice: "二要素認証を無効にしました。" },
};
export const On: Story = { args: { enabled: true } };
