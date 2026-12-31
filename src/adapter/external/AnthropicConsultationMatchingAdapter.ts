import type { ConsultationMatchingPort } from "../../domain/usecase/adapter-interface/ports.js";
import type { AnthropicMessagesClient } from "./AnthropicDocumentExtractionAdapter.js";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["matches"],
  properties: {
    matches: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "similarity"],
        properties: { id: { type: "string" }, similarity: { type: "string" } },
      },
    },
  },
};
const systemInstruction = `あなたは判断事例の検索器です。問いに対し、判断の対象と判断軸が近い事例だけを近い順に最大5件選んでください。該当する事例がなければ空の一覧にしてください。各事例について「どこが似ているか」を60字以内の日本語1文で記述してください。添付された数値は事例の選び方にだけ使い、新しい数値を作らないでください。出力は次の JSON 形式だけにしてください: {"matches":[{"id":"…","similarity":"…"}]}。事例の一覧は以下です。`;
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
      criteria: string[];
      quote: string;
    }[];
    limit: number;
    attachments?: Array<
      | {
          kind: "image";
          mediaType: "image/png" | "image/jpeg" | "image/webp";
          data: Uint8Array;
        }
      | { kind: "csv"; fileName: string; text: string }
    >;
  }) {
    const attachments = input.attachments ?? [];
    const response = await this.client.createMessage({
      model: "claude-sonnet-5-6",
      system: `${systemInstruction}\n${JSON.stringify(input.candidates)}`,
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
          content: [
            { type: "text", text: input.situation },
            ...attachments.map((attachment) =>
              attachment.kind === "image"
                ? {
                    type: "image",
                    source: {
                      type: "base64",
                      media_type: attachment.mediaType,
                      data: base64(attachment.data),
                    },
                  }
                : {
                    type: "text",
                    text: `file: ${attachment.fileName}\n${attachment.text}`,
                  },
            ),
          ],
        },
      ],
    });
    if (response.stop_reason !== "end_turn")
      throw new Error(`Anthropic stop reason: ${response.stop_reason}`);
    const text = response.content.find((x) => x.type === "text")?.text;
    if (!text) throw new Error("Anthropic response has no text");
    try {
      const parsed = JSON.parse(text) as {
        matches: { id: string; similarity: string }[];
      };
      const allowed = new Set(input.candidates.map((x) => x.id));
      return parsed.matches
        .filter((match) => allowed.has(match.id))
        .slice(0, input.limit);
    } catch (error) {
      throw new Error(
        `Invalid matching JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
const base64 = (bytes: Uint8Array): string => {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    output += alphabet[first >> 2];
    output += alphabet[((first & 3) << 4) | ((second ?? 0) >> 4)];
    output +=
      second === undefined
        ? "="
        : alphabet[((second & 15) << 2) | ((third ?? 0) >> 6)];
    output += third === undefined ? "=" : alphabet[third & 63];
  }
  return output;
};
