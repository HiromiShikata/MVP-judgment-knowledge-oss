import type { Meta, StoryObj } from "@storybook/react";
import { TotpEnrollmentPanel } from "./TotpEnrollmentPanel";

const meta = {
  title: "AccountSecurity/TotpEnrollmentPanel",
  component: TotpEnrollmentPanel,
  args: {
    enrollment: {
      secret: "JBSWY3DPEHPK3PXP",
      otpauthUrl:
        "otpauth://totp/Example:user@example.test?secret=JBSWY3DPEHPK3PXP&issuer=Example&algorithm=SHA1&digits=6&period=30",
    },
    invalid: false,
    onConfirm: () => undefined,
  },
} satisfies Meta<typeof TotpEnrollmentPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Enrolling: Story = {};
export const InvalidCode: Story = { args: { invalid: true } };
