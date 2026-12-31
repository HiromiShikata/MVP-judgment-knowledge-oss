import type { Meta, StoryObj } from "@storybook/react";
import seed from "../../../../data/seed/judgment-cases.json";
import { DocumentDetailHeader } from "./documentDetailHeader";

const meta = {
  title: "Documents/DocumentDetailHeader",
  component: DocumentDetailHeader,
  args: { title: seed[0].sourceTitle, url: seed[0].sourceUrl },
} satisfies Meta<typeof DocumentDetailHeader>;
export default meta;
export const Document: StoryObj<typeof meta> = {};
