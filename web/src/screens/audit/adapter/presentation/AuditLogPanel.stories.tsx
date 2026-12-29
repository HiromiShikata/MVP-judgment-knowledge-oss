import type { Meta, StoryObj } from "@storybook/react";
import type { AuditLogRow } from "../../domain/auditLog";
import { AuditLogPanel } from "./AuditLogPanel";

const rows: AuditLogRow[] = [
  {
    id: "entry-1",
    occurredAt: "2026-12-27T09:12:45.000Z",
    actionLabel: "契約の状態の変更",
    actorLabel: "システム",
    targetLabel: "契約",
    targetName: null,
    targetId: "tenant-a",
    ipAddress: null,
  },
  {
    id: "entry-2",
    occurredAt: "2026-12-27T08:03:11.000Z",
    actionLabel: "利用者の変更",
    actorLabel: "owner@example.com",
    targetLabel: "利用者",
    targetName: "利用者 太郎",
    targetId: null,
    ipAddress: "203.0.113.7",
  },
  {
    id: "entry-3",
    occurredAt: "2026-12-26T21:40:02.000Z",
    actionLabel: "ログイン失敗",
    actorLabel: "member@example.com",
    targetLabel: "利用者",
    targetName: null,
    targetId: "d4e5f6a7-b8c9-4a0b-8c1d-2e3f4a5b6c7d",
    ipAddress: "198.51.100.23",
  },
];

const meta = {
  title: "Audit/AuditLogPanel",
  component: AuditLogPanel,
  args: {
    onLoadMore: () => undefined,
  },
} satisfies Meta<typeof AuditLogPanel>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Loading: Story = {
  args: { state: { kind: "loading" } },
};

export const Forbidden: Story = {
  args: { state: { kind: "forbidden" } },
};

export const LoadError: Story = {
  args: {
    state: { kind: "error", message: "監査ログを読み込めませんでした。" },
  },
};

export const Empty: Story = {
  args: {
    state: {
      kind: "ready",
      rows: [],
      hasMore: false,
      loadingMore: false,
      loadMoreError: null,
    },
  },
};

export const Entries: Story = {
  args: {
    state: {
      kind: "ready",
      rows,
      hasMore: false,
      loadingMore: false,
      loadMoreError: null,
    },
  },
};

export const WithMore: Story = {
  args: {
    state: {
      kind: "ready",
      rows,
      hasMore: true,
      loadingMore: false,
      loadMoreError: null,
    },
  },
};

export const LoadingMore: Story = {
  args: {
    state: {
      kind: "ready",
      rows,
      hasMore: true,
      loadingMore: true,
      loadMoreError: null,
    },
  },
};

export const LoadMoreError: Story = {
  args: {
    state: {
      kind: "ready",
      rows,
      hasMore: true,
      loadingMore: false,
      loadMoreError: "続きを読み込めませんでした。もう一度お試しください。",
    },
  },
};
