import type { Meta, StoryObj } from "@storybook/react";
import { ConsultSubmitButton } from "./consultSubmit";

const meta = {
  title: "UI/ConsultSubmitButton",
  component: ConsultSubmitButton,
  args: { pending: false, onClick: () => {} },
} satisfies Meta<typeof ConsultSubmitButton>;
export default meta;
export const Ready: StoryObj<typeof meta> = {};
export const Pending: StoryObj<typeof meta> = { args: { pending: true } };
