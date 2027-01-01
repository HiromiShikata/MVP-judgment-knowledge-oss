import type { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import { DocumentExtractionControl } from "./documentExtractionControl";

const meta = {
  title: "Documents/DocumentExtractionControl",
  component: DocumentExtractionControl,
  args: {
    documentId: "document-23",
    status: "registered",
    pending: false,
    onExtract: () => {},
  },
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta<typeof DocumentExtractionControl>;
export default meta;
export const Registered: StoryObj<typeof meta> = {};
export const Pending: StoryObj<typeof meta> = { args: { pending: true } };
export const Failed: StoryObj<typeof meta> = { args: { status: "failed" } };
export const Stale: StoryObj<typeof meta> = {
  args: { status: "extracting", stale: true },
};
export const Review: StoryObj<typeof meta> = { args: { status: "review" } };
export const ReviewWithoutJudgment: StoryObj<typeof meta> = {
  args: { status: "review", emptyReview: true },
};
export const Extracted: StoryObj<typeof meta> = {
  args: { status: "extracted" },
};
