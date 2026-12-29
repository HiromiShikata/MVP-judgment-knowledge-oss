import type { Meta, StoryObj } from "@storybook/react";
import { PasswordResetRequestForm } from "./PasswordResetRequestForm";

const meta = {
  title: "AccountSecurity/PasswordResetRequestForm",
  component: PasswordResetRequestForm,
  args: { submitted: false, onSubmit: () => undefined },
} satisfies Meta<typeof PasswordResetRequestForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Editing: Story = {};
export const Submitted: Story = { args: { submitted: true } };
