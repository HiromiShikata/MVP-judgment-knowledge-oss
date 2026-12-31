import type { Meta, StoryObj } from "@storybook/react";
import { AppLayout, Page } from "./layout";

const meta = { title: "Layout/AppLayout", component: AppLayout } satisfies Meta<
  typeof AppLayout
>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  args: {
    children: null,
    session: null,
    pathname: "/",
    onTenantChange: () => undefined,
    onLogout: () => undefined,
  },
  render: () => (
    <AppLayout
      session={null}
      pathname="/"
      onTenantChange={() => undefined}
      onLogout={() => undefined}
    >
      <Page title="ダッシュボード">
        <p>サンプル</p>
      </Page>
    </AppLayout>
  ),
};
