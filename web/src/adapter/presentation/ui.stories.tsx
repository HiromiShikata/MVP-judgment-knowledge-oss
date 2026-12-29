import type { Meta, StoryObj } from "@storybook/react";
import { Button, Card, Input } from "./ui";

const meta = { title: "UI/Controls", component: Button } satisfies Meta<
  typeof Button
>;
export default meta;
export const Controls: StoryObj<typeof meta> = {
  render: () => (
    <Card>
      <Input aria-label="検索" placeholder="検索" />
      <Button>保存</Button>
    </Card>
  ),
};
