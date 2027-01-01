import type { Meta, StoryObj } from "@storybook/react";
import seed from "../../../../data/seed/judgment-cases.json";
import { JudgmentCaseContent } from "./judgmentCaseContent";

const meta = {
  title: "JudgmentCases/JudgmentCaseContent",
  component: JudgmentCaseContent,
  args: {
    situation: seed[0].situation,
    decision: seed[0].decision,
    reason: seed[0].reason,
  },
  decorators: [
    (Story) => (
      <dl className="dl">
        <Story />
      </dl>
    ),
  ],
} satisfies Meta<typeof JudgmentCaseContent>;
export default meta;
export const Content: StoryObj<typeof meta> = {};
