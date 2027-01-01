import type { Meta, StoryObj } from "@storybook/react";
import { SignupRequestForm } from "./SignupRequestForm";

const meta = {
  title: "Signup/SignupRequestForm",
  component: SignupRequestForm,
  args: {
    submitting: false,
    sent: false,
    failed: false,
    productName: "判断ナレッジ",
    contactEmail: "support@example.test",
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof SignupRequestForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const Submitting: Story = { args: { submitting: true } };
export const Failed: Story = { args: { failed: true } };
export const Sent: Story = { args: { sent: true } };
