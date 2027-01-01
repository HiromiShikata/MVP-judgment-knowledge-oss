import type { Meta, StoryObj } from "@storybook/react";
import { signupPlanFixture } from "../../domain/signupFixtures";
import { SignupConfirmation } from "./SignupConfirmation";

const meta = {
  title: "Signup/SignupConfirmation",
  component: SignupConfirmation,
  args: {
    plan: signupPlanFixture,
    contactEmail: "support@example.test",
    submitting: false,
    error: null,
    onStart: () => undefined,
  },
} satisfies Meta<typeof SignupConfirmation>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithError: Story = {
  args: { error: "支払いの画面を開けませんでした。" },
};
