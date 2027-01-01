import type { Meta, StoryObj } from "@storybook/react";
import { DocumentSourceLink } from "./documentSourceLink";

const meta = {
  title: "Documents/DocumentSourceLink",
  component: DocumentSourceLink,
} satisfies Meta<typeof DocumentSourceLink>;
export default meta;

export const WebUrl: StoryObj<typeof meta> = {
  args: { url: "https://example.test/document" },
};
export const NonWebUrl: StoryObj<typeof meta> = {
  args: { url: "javascript:alert(1)" },
};
export const NoUrl: StoryObj<typeof meta> = {
  args: { url: null },
};
