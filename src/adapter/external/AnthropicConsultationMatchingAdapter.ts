import type { ConsultationMatchingPort } from "../../domain/usecase/adapter-interface/ports.js";
import type { AnthropicMessagesClient } from "./AnthropicDocumentExtractionAdapter.js";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["ids"],
  properties: { ids: { type: "array", items: { type: "string" } } },
};
export class AnthropicConsultationMatchingAdapter
  implements ConsultationMatchingPort
{
  constructor(private readonly client: AnthropicMessagesClient) {}
  async rankJudgmentCases(input: {
    situation: string;
    candidates: {
      id: string;
      situation: string;
      decision: string;
      reason: string;
    }[];
    limit: number;
  }) {
    const response = await this.client.createMessage({
      model: "claude-opus-5-6",
      thinking: { type: "adaptive" },
      output_config: {
        effort: "medium",
        format: { type: "json_schema", schema },
      },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      max_tokens: 16000,
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: JSON.stringify(input) }],
        },
      ],
    });
    if (response.stop_reason !== "end_turn")
      throw new Error(`Anthropic stop reason: ${response.stop_reason}`);
    const text = response.content.find((x) => x.type === "text")?.text;
    if (!text) throw new Error("Anthropic response has no text");
    try {
      const parsed = JSON.parse(text) as { ids: string[] };
      const allowed = new Set(input.candidates.map((x) => x.id));
      return parsed.ids.filter((id) => allowed.has(id)).slice(0, input.limit);
    } catch (error) {
      throw new Error(
        `Invalid matching JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
