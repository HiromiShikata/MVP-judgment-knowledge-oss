import type { Meta, StoryObj } from "@storybook/react";
import { signupPlanFixture } from "../../domain/signupFixtures";
import { SubscriptionPlanChoice } from "./SubscriptionPlanChoice";

const meta = {
  title: "Signup/SubscriptionPlanChoice",
  component: SubscriptionPlanChoice,
  args: {
    plans: [signupPlanFixture],
    onChoose: () => undefined,
  },
} satisfies Meta<typeof SubscriptionPlanChoice>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
