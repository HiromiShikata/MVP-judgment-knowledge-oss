import type { Meta, StoryObj } from "@storybook/react";
import { RecoveryCodesPanel } from "./RecoveryCodesPanel";

const meta = {
  title: "AccountSecurity/RecoveryCodesPanel",
  component: RecoveryCodesPanel,
  args: {
    codes: [
      "AB2C-3DEF",
      "GH4J-5KMN",
      "PQ6R-7STU",
      "VW8X-9YZ2",
      "34AB-CD56",
      "EF78-GH9J",
      "KM2N-PQ3R",
      "ST4U-VW5X",
      "YZ6A-BC7D",
      "EF8G-HJ9K",
    ],
    onDone: () => undefined,
  },
} satisfies Meta<typeof RecoveryCodesPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Shown: Story = {};
