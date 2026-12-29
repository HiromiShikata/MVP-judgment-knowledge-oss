import type { Meta, StoryObj } from "@storybook/react";
import { UsageSummary } from "./UsageSummary";

const meta = {
  title: "Usage/UsageSummary",
  component: UsageSummary,
  args: {
    periodLabel: "2026年12月の利用量",
    items: [
      { label: "利用者数", used: 3, limit: 5, unit: "人" },
      { label: "AI への相談", used: 42, limit: 100, unit: "回" },
      { label: "資料の取り込み", used: 7, limit: 100, unit: "回" },
    ],
  },
} satisfies Meta<typeof UsageSummary>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const ConsultationLimitReached: Story = {
  args: {
    items: [
      { label: "利用者数", used: 5, limit: 5, unit: "人" },
      { label: "AI への相談", used: 100, limit: 100, unit: "回" },
      { label: "資料の取り込み", used: 7, limit: 100, unit: "回" },
    ],
  },
};
export const NoContract: Story = { args: { items: [] } };
