import type { Meta, StoryObj } from "@storybook/react";
import { TermsAgreementForm } from "./TermsAgreementForm";

const meta = {
  title: "Signup/TermsAgreementForm",
  component: TermsAgreementForm,
  args: {
    submitting: false,
    error: null,
    onSubmit: () => undefined,
  },
} satisfies Meta<typeof TermsAgreementForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithError: Story = {
  args: { error: "同意を記録できませんでした。" },
};
