import type { Meta, StoryObj } from "@storybook/react";
import { SignupVerifyForm } from "./SignupVerifyForm";

const meta = {
  title: "Signup/SignupVerifyForm",
  component: SignupVerifyForm,
  args: {
    submitting: false,
    error: null,
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof SignupVerifyForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const Expired: Story = {
  args: {
    error: "このリンクは無効か期限切れです。最初からやり直してください。",
  },
};
