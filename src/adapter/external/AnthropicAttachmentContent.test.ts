import { describe, expect, it } from "vitest";
import { AnthropicConsultationMatchingAdapter } from "./AnthropicConsultationMatchingAdapter.js";

const unlimitedUsage = {
  usageRepository: { reserve: async () => true },
  dailyLimit: 100,
  now: () => new Date("2027-01-02T00:00:00Z"),
};
describe("Anthropic consultation attachment content", () => {
  it("sends only the text block when there are no attachments", async () => {
    const calls: Record<string, unknown>[] = [];
    const client = {
      async createMessage(parameters: Record<string, unknown>) {
        calls.push(parameters);
        return {
          stop_reason: "end_turn",
          content: [{ type: "text", text: '{"matches":[]}' }],
        };
      },
    };
    await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases({
      situation: "相談状況",
      candidates: [],
      limit: 5,
      attachments: [],
    });
    const messages = (calls[0].messages as { content: unknown[] }[])[0];
    expect(messages.content).toHaveLength(1);
    expect(messages.content[0]).toEqual(
      expect.objectContaining({ type: "text" }),
    );
  });

  it("orders two images before a CSV content block", async () => {
    const calls: Record<string, unknown>[] = [];
    const client = {
      async createMessage(parameters: Record<string, unknown>) {
        calls.push(parameters);
        return {
          stop_reason: "end_turn",
          content: [{ type: "text", text: '{"matches":[]}' }],
        };
      },
    };
    await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases({
      situation: "相談状況",
      candidates: [],
      limit: 5,
      attachments: [
        { kind: "image", mediaType: "image/png", data: new Uint8Array([1]) },
        { kind: "image", mediaType: "image/jpeg", data: new Uint8Array([2]) },
        { kind: "csv", fileName: "measurements.csv", text: "value\n1\n" },
      ],
    });
    const messages = (calls[0].messages as { content: unknown[] }[])[0];
    expect(messages.content[1]).toEqual(
      expect.objectContaining({
        type: "image",
        source: expect.objectContaining({ media_type: "image/png" }),
      }),
    );
    expect(messages.content[2]).toEqual(
      expect.objectContaining({
        type: "image",
        source: expect.objectContaining({ media_type: "image/jpeg" }),
      }),
    );
    expect(messages.content[3]).toEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("measurements.csv"),
      }),
    );
  });

  it("orders text, image, and CSV content blocks and encodes image bytes", async () => {
    const calls: Record<string, unknown>[] = [];
    const client = {
      async createMessage(parameters: Record<string, unknown>) {
        calls.push(parameters);
        return {
          stop_reason: "end_turn",
          content: [{ type: "text", text: '{"matches":[]}' }],
        };
      },
    };
    const imageBytes = new Uint8Array([0, 1, 2, 255]);
    const csvText = "time,value\n1,2\n";
    const matchingInput = {
      situation: "相談状況",
      candidates: [],
      limit: 5,
      attachments: [
        { kind: "image", mediaType: "image/png", data: imageBytes },
        { kind: "csv", fileName: "measurements.csv", text: csvText },
      ],
    };
    await new AnthropicConsultationMatchingAdapter(
      client,
      unlimitedUsage,
    ).rankJudgmentCases(matchingInput);
    const messages = (calls[0].messages as { content: unknown[] }[])[0];
    expect(messages.content[0]).toEqual(
      expect.objectContaining({ type: "text" }),
    );
    expect(messages.content[1]).toEqual({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: "AAEC/w==" },
    });
    expect(messages.content[2]).toEqual(
      expect.objectContaining({
        type: "text",
        text: expect.stringContaining("measurements.csv"),
      }),
    );
    expect(messages.content[2]).toEqual(
      expect.objectContaining({ text: expect.stringContaining(csvText) }),
    );
  });
});
