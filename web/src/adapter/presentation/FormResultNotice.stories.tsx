import type { Meta, StoryObj } from "@storybook/react";
import { paymentRequiredReason } from "../repository/apiFailure";
import { FormResultNotice } from "./FormResultNotice";

const meta = {
  title: "Layout/FormResultNotice",
  component: FormResultNotice,
  args: { canManageContract: true },
} satisfies Meta<typeof FormResultNotice>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Saved: Story = {
  args: { result: { kind: "text", text: "保存しました" } },
};

export const PaymentRequiredForOwner: Story = {
  args: {
    result: {
      kind: "failure",
      failure: { status: 402, message: paymentRequiredReason },
    },
    canManageContract: true,
  },
};

export const PaymentRequiredForMember: Story = {
  args: {
    result: {
      kind: "failure",
      failure: { status: 402, message: paymentRequiredReason },
    },
    canManageContract: false,
  },
};
