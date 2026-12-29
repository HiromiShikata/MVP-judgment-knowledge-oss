import type { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import { paymentRequiredReason } from "../repository/apiFailure";
import { ApiFailureNotice } from "./ApiFailureNotice";

const meta = {
  title: "Layout/ApiFailureNotice",
  component: ApiFailureNotice,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  args: {
    failure: { status: 500, message: "読み込みに失敗しました" },
    canManageContract: false,
  },
} satisfies Meta<typeof ApiFailureNotice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ServerFailure: Story = {};
export const PaymentRequiredForOwner: Story = {
  args: {
    failure: { status: 402, message: paymentRequiredReason },
    canManageContract: true,
  },
};
export const PaymentRequiredForMember: Story = {
  args: {
    failure: { status: 402, message: paymentRequiredReason },
    canManageContract: false,
  },
};
