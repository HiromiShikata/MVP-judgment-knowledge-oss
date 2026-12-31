import type { Meta, StoryObj } from "@storybook/react";
import { AccessDeniedNotice } from "./accessDenied";

const meta = {
  title: "UI/AccessDeniedNotice",
  component: AccessDeniedNotice,
} satisfies Meta<typeof AccessDeniedNotice>;
export default meta;
export const Default: StoryObj<typeof meta> = {};
