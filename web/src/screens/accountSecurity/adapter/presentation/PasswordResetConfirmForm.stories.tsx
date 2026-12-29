import type { Meta, StoryObj } from "@storybook/react";
import { PasswordResetConfirmForm } from "./PasswordResetConfirmForm";

const meta = {
  title: "AccountSecurity/PasswordResetConfirmForm",
  component: PasswordResetConfirmForm,
  args: { state: "editing", onSubmit: () => undefined },
} satisfies Meta<typeof PasswordResetConfirmForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editing: Story = {};
export const Invalid: Story = { args: { state: "invalid" } };
export const Done: Story = { args: { state: "done" } };
