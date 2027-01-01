import type { Meta, StoryObj } from "@storybook/react";
import { UsageLimitMeter } from "./UsageLimitMeter";

const meta = {
  title: "Usage/UsageLimitMeter",
  component: UsageLimitMeter,
} satisfies Meta<typeof UsageLimitMeter>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithinLimits: Story = {
  args: {
    items: [
      { label: "利用者数", used: 3, limit: 5, unit: "人" },
      { label: "AI への相談", used: 40, limit: 100, unit: "回" },
      { label: "資料の取り込み", used: 2, limit: 10, unit: "回" },
    ],
  },
};

export const ReachedLimit: Story = {
  args: {
    items: [
      { label: "利用者数", used: 5, limit: 5, unit: "人" },
      { label: "AI への相談", used: 100, limit: 100, unit: "回" },
    ],
  },
};
