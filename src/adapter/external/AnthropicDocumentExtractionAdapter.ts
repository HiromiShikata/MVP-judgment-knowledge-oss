import type {
  DocumentExtractionPort,
  ExtractedJudgmentCase,
} from "../../domain/usecase/adapter-interface/ports.js";
export type AnthropicMessagesClient = {
  createMessage(params: Record<string, unknown>): Promise<{
    stop_reason: string | null;
    content: { type: string; text?: string }[];
  }>;
};
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["cases"],
  properties: {
    cases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "situation",
          "decision",
          "reason",
          "page",
          "quote",
          "criteria",
          "deciders",
        ],
        properties: {
          situation: { type: "string" },
          decision: { type: "string" },
          reason: { type: "string" },
          page: { type: "number" },
          quote: { type: "string" },
          criteria: { type: "array", items: { type: "string" } },
          deciders: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "organization"],
              properties: {
                name: { type: "string" },
                organization: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
};
export class AnthropicDocumentExtractionAdapter
  implements DocumentExtractionPort
{
  constructor(private readonly client: AnthropicMessagesClient) {}
  async extractJudgmentCases(input: {
    title: string;
    source: { kind: "pdf"; data: Uint8Array } | { kind: "url"; url: string };
  }): Promise<ExtractedJudgmentCase[]> {
    const document =
      input.source.kind === "pdf"
        ? {
            type: "document",
            source: {
              type: "base64",
              media_type: "application/pdf",
              data: Buffer.from(input.source.data).toString("base64"),
            },
          }
        : { type: "document", source: { type: "url", url: input.source.url } };
    const response = await this.client.createMessage({
      model: "claude-opus-5-6",
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema },
      },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 64000,
      messages: [
        {
          role: "user",
          content: [
            document,
            {
              type: "text",
              text: `資料名: ${input.title} の判断事例を抽出してください。`,
            },
          ],
        },
      ],
    });
    if (response.stop_reason !== "end_turn")
      throw new Error(`Anthropic stop reason: ${response.stop_reason}`);
    const text = response.content.find((x) => x.type === "text")?.text;
    if (!text) throw new Error("Anthropic response has no text");
    try {
      const parsed = JSON.parse(text) as { cases: ExtractedJudgmentCase[] };
      return parsed.cases;
    } catch (error) {
      throw new Error(
        `Invalid extraction JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
