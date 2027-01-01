import type { Meta, StoryObj } from "@storybook/react";
import { SessionLogoutButton } from "./SessionLogoutButton";

const meta = {
  title: "Signup/SessionLogoutButton",
  component: SessionLogoutButton,
  args: { onLogout: () => undefined },
} satisfies Meta<typeof SessionLogoutButton>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
