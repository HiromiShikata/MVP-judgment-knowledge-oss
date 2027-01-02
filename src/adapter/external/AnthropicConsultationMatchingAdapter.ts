import type { ConsultationMatchingPort } from "../../domain/usecase/adapter-interface/ports.js";
import {
  AiDailyLimitExceededError,
  nextUtcMidnight,
} from "./AiDailyLimitExceededError.js";
import type { AnthropicMessagesClient } from "./AnthropicDocumentExtractionAdapter.js";
import { matchingSystemInstruction } from "./sharedJudgmentInstructions.js";

type UsageRepository = {
  reserve(input: {
    kind: "consultation" | "extraction";
    limit: number;
    now: Date;
  }): Promise<boolean>;
};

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
export class AnthropicConsultationMatchingAdapter
  implements ConsultationMatchingPort
{
  constructor(
    private readonly client: AnthropicMessagesClient,
    private readonly options: {
      usageRepository: UsageRepository;
      dailyLimit: number;
      now: () => Date;
    },
  ) {}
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
    const now = this.options.now();
    if (
      !(await this.options.usageRepository.reserve({
        kind: "consultation",
        limit: this.options.dailyLimit,
        now,
      }))
    )
      throw new AiDailyLimitExceededError(nextUtcMidnight(now));
    const response = await this.client.createMessage({
      model: "claude-sonnet-5-6",
      system: `${matchingSystemInstruction}\n${JSON.stringify(input.candidates)}`,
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
