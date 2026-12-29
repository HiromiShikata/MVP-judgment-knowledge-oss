import type { Meta, StoryObj } from "@storybook/react";
import { MemoryRouter } from "react-router-dom";
import {
  legalDocumentFixture,
  signupPlanFixture,
} from "../../domain/signupFixtures";
import { LegalDocumentView } from "./LegalDocumentView";
import { SignupConfirmation } from "./SignupConfirmation";
import { SignupRequestForm } from "./SignupRequestForm";
import { SignupVerifyForm } from "./SignupVerifyForm";
import { SubscriptionPlanChoice } from "./SubscriptionPlanChoice";
import { TermsAgreementForm } from "./TermsAgreementForm";

const meta = {
  title: "Signup/Screens",
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj;

export const SignupScreen: Story = {
  render: () => (
    <SignupRequestForm
      submitting={false}
      sent={false}
      failed={false}
      onSubmit={() => undefined}
    />
  ),
};
export const SignupVerifyScreen: Story = {
  render: () => (
    <SignupVerifyForm
      submitting={false}
      error={null}
      onSubmit={() => undefined}
    />
  ),
};
export const LegalScreen: Story = {
  render: () => (
    <LegalDocumentView
      title="利用規約"
      version={legalDocumentFixture.version}
      bodyMarkdown={legalDocumentFixture.bodyMarkdown}
    />
  ),
};
export const PlanScreen: Story = {
  render: () => (
    <SubscriptionPlanChoice
      plans={[signupPlanFixture]}
      onChoose={() => undefined}
    />
  ),
};
export const AgreementScreen: Story = {
  render: () => (
    <TermsAgreementForm
      submitting={false}
      error={null}
      onSubmit={() => undefined}
    />
  ),
};
export const ConfirmScreen: Story = {
  render: () => (
    <SignupConfirmation
      plan={signupPlanFixture}
      submitting={false}
      error={null}
      onStart={() => undefined}
    />
  ),
};
