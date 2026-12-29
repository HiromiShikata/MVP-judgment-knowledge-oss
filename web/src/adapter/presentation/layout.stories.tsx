import type { Meta, StoryObj } from "@storybook/react";
import { AppLayout, Page } from "./layout";

const meta = { title: "Layout/AppLayout", component: AppLayout } satisfies Meta<
  typeof AppLayout
>;
export default meta;
export const Default: StoryObj<typeof meta> = {
  args: { children: null },
  render: () => (
    <AppLayout>
      <Page title="ダッシュボード">
        <p>サンプル</p>
      </Page>
    </AppLayout>
  ),
};
