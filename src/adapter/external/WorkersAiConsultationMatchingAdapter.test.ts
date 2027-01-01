import { describe, expect, it, vi } from "vitest";
import type { AiDailyLimitExceededError } from "./AiDailyLimitExceededError.js";
import {
  matchingSystemInstruction,
  workersAiMatchingAddition,
} from "./sharedJudgmentInstructions.js";
import { gemmaModel } from "./WorkersAiClient.js";
import { WorkersAiConsultationMatchingAdapter } from "./WorkersAiConsultationMatchingAdapter.js";

const candidates = [
  {
    id: "case-1",
    situation: "状況一",
    decision: "判断一",
    reason: "理由一",
    criteria: ["安全性"],
    quote: "引用一",
  },
  {
    id: "case-2",
    situation: "状況二",
    decision: "判断二",
    reason: "理由二",
    criteria: ["品質"],
    quote: "引用二",
  },
];

const createAdapter = (run: ReturnType<typeof vi.fn>, reserved = true) => {
  const usageRepository = { reserve: vi.fn(async () => reserved) };
  const ai = { run, toMarkdown: vi.fn() };
  return {
    adapter: new WorkersAiConsultationMatchingAdapter({
      ai,
      usageRepository,
      dailyLimit: 2,
      now: () => new Date("2026-12-30T12:00:00Z"),
    }),
    usageRepository,
  };
};

const rank = (adapter: WorkersAiConsultationMatchingAdapter, limit = 5) =>
  adapter.rankJudgmentCases({ situation: "相談状況", candidates, limit });

describe("WorkersAiConsultationMatchingAdapter", () => {
  it("uses zero temperature for consultation matching", async () => {
    const run = vi.fn().mockResolvedValue(JSON.stringify({ matches: [] }));
    const { adapter } = createAdapter(run);
    await rank(adapter);
    expect(run.mock.calls[0]?.[1]).toHaveProperty("temperature", 0);
  });

  it.each([
    {
      name: "selected case",
      content:
        '{"matches":[{"id":"case-1","similarity":"近い","criteria":["安全性"]}]}',
      expected: [{ id: "case-1", similarity: "近い" }],
    },
    { name: "no matches", content: '{"matches":[]}', expected: [] },
  ])(
    "handles a real chat-completion reply with $name",
    async ({ content, expected }) => {
      const run = vi.fn().mockResolvedValue({
        id: "chatcmpl-x",
        object: "chat.completion",
        model: gemmaModel,
        choices: [
          {
            index: 0,
            message: { role: "assistant", content },
            finish_reason: "stop",
          },
        ],
        usage: {
          prompt_tokens: 3098,
          completion_tokens: 5,
          total_tokens: 3103,
          neurons: 28.29,
        },
      });
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual(expected);
    },
  );

  it("handles a plain empty object as no matches", async () => {
    const { adapter } = createAdapter(vi.fn().mockResolvedValue({}));
    await expect(rank(adapter)).resolves.toEqual([]);
  });

  it("builds the Workers AI request with the shared instruction and guardrails", async () => {
    const run = vi.fn().mockResolvedValue(
      JSON.stringify({
        matches: [{ id: "case-2", similarity: "同じ判断軸" }],
      }),
    );
    const { adapter } = createAdapter(run);
    await expect(rank(adapter)).resolves.toEqual([
      { id: "case-2", similarity: "同じ判断軸" },
    ]);
    expect(run).toHaveBeenCalledWith(
      gemmaModel,
      expect.objectContaining({
        max_tokens: 800,
        chat_template_kwargs: { enable_thinking: false },
        response_format: { type: "json_object" },
      }),
    );
    const request = run.mock.calls[0]?.[1] as {
      messages: { role: string; content: unknown }[];
    };
    expect(request.messages[0]).toEqual({
      role: "system",
      content: `${matchingSystemInstruction}\n${JSON.stringify(candidates)}\n${workersAiMatchingAddition}`,
    });
  });

  it.each([
    {
      name: "normal response shape",
      response: JSON.stringify({
        matches: [{ id: "case-1", similarity: "近い" }],
      }),
      expected: [{ id: "case-1", similarity: "近い" }],
    },
    { name: "empty object no-match shape", response: "{}", expected: [] },
    {
      name: "item with extra criteria shape",
      response: JSON.stringify({
        matches: [{ id: "case-1", similarity: "近い", criteria: ["安全性"] }],
      }),
      expected: [{ id: "case-1", similarity: "近い" }],
    },
    {
      name: "unrelated candidate shape",
      response: JSON.stringify({
        matches: [{ id: "unrelated", similarity: "近い" }],
      }),
      expected: [],
    },
  ])(
    "handles the required response shape: $name",
    async ({ response, expected }) => {
      const run = vi.fn().mockResolvedValue(response);
      const { adapter, usageRepository } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual(expected);
      expect(run).toHaveBeenCalledTimes(1);
      expect(usageRepository.reserve).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    { name: "invalid JSON", response: "not-json" },
    { name: "non-object JSON", response: JSON.stringify([]) },
    {
      name: "non-empty object without matches",
      response: JSON.stringify({ note: "x" }),
    },
    {
      name: "matches is not an array",
      response: JSON.stringify({ matches: {} }),
    },
    {
      name: "item is not an object",
      response: JSON.stringify({ matches: ["bad"] }),
    },
    {
      name: "item id is not a string",
      response: JSON.stringify({ matches: [{ id: 1, similarity: "近い" }] }),
    },
    {
      name: "item similarity is not a string",
      response: JSON.stringify({ matches: [{ id: "case-1", similarity: 1 }] }),
    },
  ])("retries once for $name and then throws", async ({ response }) => {
    const run = vi.fn().mockResolvedValue(response);
    const { adapter, usageRepository } = createAdapter(run);
    await expect(rank(adapter)).rejects.toThrow("Invalid matching JSON");
    expect(run).toHaveBeenCalledTimes(2);
    expect(usageRepository.reserve).toHaveBeenCalledTimes(2);
  });

  it("logs the first failed attempt before returning the retry result", async () => {
    const run = vi
      .fn()
      .mockResolvedValueOnce("not-json")
      .mockResolvedValue(
        JSON.stringify({ matches: [{ id: "case-2", similarity: "再試行" }] }),
      );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual([
        { id: "case-2", similarity: "再試行" },
      ]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "Workers AI attempt failed, retrying:",
        "SyntaxError",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("logs the first failure and preserves the last failure as the final cause", async () => {
    const lastInvalidResponse = "also-not-json";
    let expectedLastError: Error | undefined;
    try {
      JSON.parse(lastInvalidResponse);
    } catch (error) {
      expectedLastError = error as Error;
    }
    const run = vi
      .fn()
      .mockResolvedValueOnce("not-json")
      .mockResolvedValue(lastInvalidResponse);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      const result = rank(adapter);
      await expect(result).rejects.toMatchObject({
        message: expect.stringContaining("Invalid matching JSON"),
        cause: expect.any(Error),
      });
      await expect(result).rejects.toMatchObject({
        cause: expect.objectContaining({ message: expectedLastError?.message }),
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "Workers AI attempt failed, retrying:",
        "SyntaxError",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("logs an unknown matching id when it discards it", async () => {
    const run = vi
      .fn()
      .mockResolvedValue(
        JSON.stringify({ matches: [{ id: "unknown", similarity: "近い" }] }),
      );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded matching result: unknown id",
        0,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              argument !== "Discarded matching result: unknown id" &&
              argument.includes("unknown"),
          ),
      ).toBe(false);
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" && argument.includes("近い"),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs a duplicate matching id when it discards it", async () => {
    const run = vi.fn().mockResolvedValue(
      JSON.stringify({
        matches: [
          { id: "case-1", similarity: "最初" },
          { id: "case-1", similarity: "後" },
        ],
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual([
        { id: "case-1", similarity: "最初" },
      ]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded matching result: duplicate",
        1,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["case-1", "後"].some((text) => argument.includes(text)),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs an invalid matching explanation when it discards it", async () => {
    const run = vi
      .fn()
      .mockResolvedValue(
        JSON.stringify({ matches: [{ id: "case-1", similarity: "  " }] }),
      );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded matching result: invalid explanation",
        0,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["case-1", "近い"].some((text) => argument.includes(text)),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs an over-length matching explanation when it discards it", async () => {
    const run = vi.fn().mockResolvedValue(
      JSON.stringify({
        matches: [{ id: "case-1", similarity: "あ".repeat(61) }],
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter)).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded matching result: over-length explanation",
        0,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["case-1", "あ".repeat(61)].some((text) =>
                argument.includes(text),
              ),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("logs an over-limit matching item when it discards it", async () => {
    const run = vi.fn().mockResolvedValue(
      JSON.stringify({
        matches: [
          { id: "case-1", similarity: "一" },
          { id: "case-2", similarity: "二" },
        ],
      }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const { adapter } = createAdapter(run);
      await expect(rank(adapter, 1)).resolves.toEqual([
        { id: "case-1", similarity: "一" },
      ]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded matching result: over-limit item",
        1,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["case-2", "二"].some((text) => argument.includes(text)),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("does not retry or re-reserve when the matching AI call rejects", async () => {
    const bindingError = new Error("binding down");
    const run = vi.fn().mockRejectedValue(bindingError);
    const { adapter, usageRepository } = createAdapter(run);

    await expect(rank(adapter)).rejects.toBe(bindingError);
    expect(run).toHaveBeenCalledTimes(1);
    expect(usageRepository.reserve).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      name: "unknown id",
      matches: [{ id: "unknown", similarity: "近い" }],
      expected: [],
    },
    {
      name: "duplicate id keeps the first",
      matches: [
        { id: "case-1", similarity: "最初" },
        { id: "case-1", similarity: "後" },
      ],
      expected: [{ id: "case-1", similarity: "最初" }],
    },
    {
      name: "empty similarity",
      matches: [{ id: "case-1", similarity: "  " }],
      expected: [],
    },
    {
      name: "similarity longer than 60 Unicode characters",
      matches: [{ id: "case-1", similarity: "あ".repeat(61) }],
      expected: [],
    },
    {
      name: "over-limit matches are truncated",
      matches: [
        { id: "case-1", similarity: "一" },
        { id: "case-2", similarity: "二" },
      ],
      expected: [{ id: "case-1", similarity: "一" }],
    },
  ])(
    "drops content problem: $name without retry",
    async ({ matches, expected }) => {
      const run = vi.fn().mockResolvedValue(JSON.stringify({ matches }));
      const { adapter, usageRepository } = createAdapter(run);
      await expect(rank(adapter, 1)).resolves.toEqual(expected);
      expect(run).toHaveBeenCalledTimes(1);
      expect(usageRepository.reserve).toHaveBeenCalledTimes(1);
    },
  );

  it("accepts a trimmed similarity at the 60-character limit", async () => {
    const similarity = `  ${"あ".repeat(60)}  `;
    const run = vi
      .fn()
      .mockResolvedValue(
        JSON.stringify({ matches: [{ id: "case-1", similarity }] }),
      );
    const { adapter } = createAdapter(run);
    await expect(rank(adapter, 1)).resolves.toEqual([
      { id: "case-1", similarity },
    ]);
  });

  it("accepts an object response and reserves before the model call", async () => {
    const run = vi.fn().mockResolvedValue({ response: { matches: [] } });
    const { adapter, usageRepository } = createAdapter(run);
    await expect(rank(adapter, 1)).resolves.toEqual([]);
    expect(usageRepository.reserve).toHaveBeenCalledBefore(run);
  });

  it("throws the daily limit error before calling the model", async () => {
    const run = vi.fn();
    const { adapter, usageRepository } = createAdapter(run, false);
    await expect(rank(adapter, 1)).rejects.toMatchObject({
      name: "AiDailyLimitExceededError",
      resumeAt: new Date("2026-12-31T00:00:00Z"),
    } satisfies Partial<AiDailyLimitExceededError>);
    expect(run).not.toHaveBeenCalled();
    expect(usageRepository.reserve).toHaveBeenCalledWith({
      kind: "consultation",
      limit: 2,
      now: new Date("2026-12-30T12:00:00Z"),
    });
  });
});
