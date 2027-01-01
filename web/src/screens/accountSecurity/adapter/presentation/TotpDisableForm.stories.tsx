import type { Meta, StoryObj } from "@storybook/react";
import { TotpDisableForm } from "./TotpDisableForm";

const meta = {
  title: "AccountSecurity/TotpDisableForm",
  component: TotpDisableForm,
  args: { status: "idle", onSubmit: () => undefined },
} satisfies Meta<typeof TotpDisableForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Idle: Story = {};
export const Refused: Story = { args: { status: "refused" } };
export const WrongPassword: Story = { args: { status: "failed" } };
export const Disabled: Story = { args: { status: "disabled" } };
