import type { Meta, StoryObj } from "@storybook/react";
import { SecondFactorForm } from "./SecondFactorForm";

const meta = {
  title: "AccountSecurity/SecondFactorForm",
  component: SecondFactorForm,
  args: {
    mode: "totp",
    invalid: false,
    onModeChange: () => undefined,
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof SecondFactorForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const TotpCode: Story = {};
export const RecoveryCode: Story = { args: { mode: "recoveryCode" } };
export const Invalid: Story = { args: { invalid: true } };
