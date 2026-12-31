import type { Meta, StoryObj } from "@storybook/react";
import { DocumentExtractionNotice } from "./documentExtractionNotice";

const meta = {
  title: "Documents/DocumentExtractionNotice",
  component: DocumentExtractionNotice,
  args: {
    message:
      "1日の利用上限に達しました。2030年1月1日 09:00（日本時間）以降に利用できます。",
  },
} satisfies Meta<typeof DocumentExtractionNotice>;
export default meta;
export const Notice: StoryObj<typeof meta> = {};

export const Failure: StoryObj<typeof meta> = {
  args: { message: "判断を抽出できませんでした。もう一度抽出できます。" },
};
