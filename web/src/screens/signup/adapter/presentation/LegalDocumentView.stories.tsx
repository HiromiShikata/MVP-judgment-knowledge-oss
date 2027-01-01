import type { Meta, StoryObj } from "@storybook/react";
import { legalDocumentFixture } from "../../domain/signupFixtures";
import { LegalDocumentView } from "./LegalDocumentView";

const meta = {
  title: "Signup/LegalDocumentView",
  component: LegalDocumentView,
  args: {
    title: "利用規約",
    version: legalDocumentFixture.version,
    bodyMarkdown: legalDocumentFixture.bodyMarkdown,
  },
} satisfies Meta<typeof LegalDocumentView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
