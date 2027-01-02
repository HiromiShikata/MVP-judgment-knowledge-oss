import { describe, expect, it } from "vitest";
import { AnthropicConsultationMatchingAdapter } from "./AnthropicConsultationMatchingAdapter.js";
import { AnthropicDocumentExtractionAdapter } from "./AnthropicDocumentExtractionAdapter.js";

type RecordedClient = {
  calls: Record<string, unknown>[];
  createMessage: (parameters: Record<string, unknown>) => Promise<{
    stop_reason: string | null;
    content: { type: string; text?: string }[];
  }>;
};

const createClient = (
  text: string,
  stopReason = "end_turn",
): RecordedClient => {
  const client: RecordedClient = {
    calls: [],
    async createMessage(parameters) {
      client.calls.push(parameters);
      return { stop_reason: stopReason, content: [{ type: "text", text }] };
    },
  };
  return client;
};

const assertStrictJsonSchema = (value: unknown): void => {
  if (!value || typeof value !== "object") return;
  const objectValue = value as Record<string, unknown>;
  if (objectValue.type === "object") {
    expect(objectValue.additionalProperties).toBe(false);
    expect(Array.isArray(objectValue.required)).toBe(true);
  }
  for (const child of Object.values(objectValue)) {
    if (Array.isArray(child)) child.forEach(assertStrictJsonSchema);
    else assertStrictJsonSchema(child);
  }
};

const assertCommonRequest = (
  parameters: Record<string, unknown>,
  maxTokens: number,
  model = "claude-opus-5-6",
): void => {
  expect(parameters.model).toBe(model);
  expect(parameters.thinking).toEqual({ type: "adaptive" });
  expect(parameters.output_config).toMatchObject({
    effort: "medium",
    format: { type: "json_schema" },
  });
  const outputConfig = parameters.output_config as Record<string, unknown>;
  const format = outputConfig.format as Record<string, unknown>;
  assertStrictJsonSchema(format.schema);
  expect(parameters.betas).toEqual(["server-side-fallback-2026-07-01"]);
  expect(parameters.fallbacks).toBe("default");
  expect(parameters.max_tokens).toBe(maxTokens);
};

const unlimitedUsage = {
  usageRepository: { reserve: async () => true },
  dailyLimit: 100,
  now: () => new Date("2027-01-02T00:00:00Z"),
};
describe("AnthropicDocumentExtractionAdapter", () => {
  it("sends a PDF document before the extraction prompt with exact request settings", async () => {
    const client = createClient(
      JSON.stringify({
        cases: [
          {
            situation: "状況",
            decision: "判断",
            reason: "理由",
            page: 2,
            quote: "引用",
            criteria: ["安全性"],
            deciders: [{ name: "佐藤", organization: "開発課" }],
          },
        ],
      }),
    );
    const result = await new AnthropicDocumentExtractionAdapter(
      client,
    ).extractJudgmentCases({
      title: "制御判断集",
      source: { kind: "pdf", data: new Uint8Array([1, 2]) },
    });

    expect(result).toEqual([
      {
        situation: "状況",
        decision: "判断",
        reason: "理由",
        page: 2,
        quote: "引用",
        criteria: ["安全性"],
        deciders: [{ name: "佐藤", organization: "開発課" }],
      },
    ]);
    const parameters = client.calls[0] as Record<string, unknown>;
    assertCommonRequest(parameters, 64000);
    const messages = parameters.messages as { content: unknown[] }[];
    expect(messages).toHaveLength(1);
    expect(messages[0]?.content[0]).toEqual({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: "AQI=" },
    });
    expect(messages[0]?.content[1]).toMatchObject({ type: "text" });
  });

  it("sends a URL document before the extraction prompt", async () => {
    const client = createClient(JSON.stringify({ cases: [] }));
    await new AnthropicDocumentExtractionAdapter(client).extractJudgmentCases({
      title: "品質判断集",
      source: { kind: "url", url: "https://example.test/quality.pdf" },
    });

    const parameters = client.calls[0] as Record<string, unknown>;
    assertCommonRequest(parameters, 64000);
    const messages = parameters.messages as { content: unknown[] }[];
    expect(messages[0]?.content[0]).toEqual({
      type: "document",
      source: { type: "url", url: "https://example.test/quality.pdf" },
    });
    expect(messages[0]?.content[1]).toMatchObject({ type: "text" });
  });

  it("rejects every non-terminal extraction stop reason", async () => {
    for (const stopReason of [
      "refusal",
      "max_tokens",
      "schema_enforcement_failed",
    ]) {
      const adapter = new AnthropicDocumentExtractionAdapter(
        createClient("{}", stopReason),
      );
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "url", url: "https://example.test/a.pdf" },
        }),
      ).rejects.toThrow(stopReason);
    }
  });

  it("rejects extraction output containing invalid JSON", async () => {
    await expect(
      new AnthropicDocumentExtractionAdapter(
        createClient("not-json"),
      ).extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: "https://example.test/a.pdf" },
      }),
    ).rejects.toThrow();
  });
});

describe("AnthropicConsultationMatchingAdapter", () => {
  const candidates = [
    {
      id: "case-1",
      situation: "一",
      decision: "二",
      reason: "三",
      criteria: ["安全性"],
      quote: "引用一",
    },
    {
      id: "case-2",
      situation: "四",
      decision: "五",
      reason: "六",
      criteria: ["品質"],
      quote: "引用二",
    },
    {
      id: "case-3",
      situation: "七",
      decision: "八",
      reason: "九",
      criteria: ["費用"],
      quote: "引用三",
    },
  ];

  it("sends the matching request with exact settings and parses ids", async () => {
    const client = createClient(
      JSON.stringify({
        matches: [
          { id: "case-2", similarity: "同じ" },
          { id: "case-1", similarity: "近い" },
        ],
      }),
    );
    const result = await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases({
      situation: "相談状況",
      candidates,
      limit: 5,
    });

    expect(result).toEqual([
      { id: "case-2", similarity: "同じ" },
      { id: "case-1", similarity: "近い" },
    ]);
    const parameters = client.calls[0] as Record<string, unknown>;
    assertCommonRequest(parameters, 16000, "claude-sonnet-5-6");
    const messages = parameters.messages as { content: unknown[] }[];
    expect(messages).toHaveLength(1);
    expect(messages[0]?.content).toEqual([
      expect.objectContaining({ type: "text" }),
    ]);
    expect(JSON.stringify(parameters)).toContain("相談状況");
    expect(JSON.stringify(parameters)).toContain("case-3");
    expect(parameters.system).toContain("判断軸");
    expect(parameters.system).toContain("引用");
    expect(JSON.stringify(parameters.system)).toContain("安全性");
  });

  it("drops unknown ids and cuts the ranked result to the requested limit", async () => {
    const client = createClient(
      JSON.stringify({
        matches: [
          { id: "case-3", similarity: "三" },
          { id: "unknown", similarity: "不明" },
          { id: "case-2", similarity: "二" },
          { id: "case-1", similarity: "一" },
        ],
      }),
    );
    const result = await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases({
      situation: "状況",
      candidates,
      limit: 2,
    });

    expect(result).toEqual([
      { id: "case-3", similarity: "三" },
      { id: "case-2", similarity: "二" },
    ]);
  });

  it("sends each attachment once as a typed content block without serializing attachment bytes", async () => {
    const client = createClient(JSON.stringify({ matches: [] }));
    await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases({
      situation: "相談状況",
      candidates,
      limit: 5,
      attachments: [
        { kind: "image", mediaType: "image/png", data: new Uint8Array([1, 2]) },
        { kind: "csv", fileName: "測定.csv", text: "時刻,値\n1,2" },
      ],
    });
    const parameters = client.calls[0] as Record<string, unknown>;
    const message = (parameters.messages as { content: unknown[] }[])[0];
    expect(
      message.content.filter(
        (item) => (item as { type: string }).type === "image",
      ),
    ).toHaveLength(1);
    expect(
      message.content.filter(
        (item) => (item as { type: string }).type === "text",
      ),
    ).toHaveLength(2);
    expect(JSON.stringify(message.content[0])).not.toContain("測定.csv");
    expect(JSON.stringify(message.content)).not.toContain("Uint8Array");
  });

  it("rejects every non-terminal matching stop reason", async () => {
    for (const stopReason of [
      "refusal",
      "max_tokens",
      "schema_enforcement_failed",
    ]) {
      const adapter = new AnthropicConsultationMatchingAdapter(
        createClient("{}", stopReason),
        unlimitedUsage,
      );
      await expect(
        adapter.rankJudgmentCases({ situation: "状況", candidates, limit: 2 }),
      ).rejects.toThrow(stopReason);
    }
  });

  it("rejects matching output containing invalid JSON", async () => {
    await expect(
      new AnthropicConsultationMatchingAdapter(
        createClient("{"),
        unlimitedUsage,
      ).rankJudgmentCases({
        situation: "状況",
        candidates,
        limit: 2,
      }),
    ).rejects.toThrow();
  });
});

describe("Anthropic consultation daily limit", () => {
  it("does not call the model once the daily consultation limit is reserved", async () => {
    const client = createClient(JSON.stringify({ matches: [] }));
    const adapter = new AnthropicConsultationMatchingAdapter(client, {
      usageRepository: { reserve: async () => false },
      dailyLimit: 1,
      now: () => new Date("2027-01-02T10:00:00Z"),
    });
    await expect(
      adapter.rankJudgmentCases({
        situation: "状況",
        candidates: [],
        limit: 2,
      }),
    ).rejects.toThrow("1日の利用上限");
    expect(client.calls).toHaveLength(0);
  });
});
