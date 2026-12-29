import type { Meta, StoryObj } from "@storybook/react";
import { SsoConnectionForm } from "./SsoConnectionForm";

const configured = {
  issuer: "https://idp.example.com",
  clientId: "judgment-knowledge",
  enabled: true,
  hasClientSecret: true,
  callbackUrl: "https://app.example.com/api/auth/oidc/callback",
};

const meta = {
  title: "Sso/SsoConnectionForm",
  component: SsoConnectionForm,
  args: { connection: null, status: "idle", onSave: () => undefined },
} satisfies Meta<typeof SsoConnectionForm>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unconfigured: Story = {};
export const Configured: Story = { args: { connection: configured } };
export const Saved: Story = {
  args: { connection: configured, status: "saved" },
};
export const SaveFailed: Story = {
  args: { connection: configured, status: "failed" },
};
export const Narrow: Story = {
  args: { connection: configured },
  decorators: [
    (Story) => (
      <div style={{ width: 375 }}>
        <Story />
      </div>
    ),
  ],
};
