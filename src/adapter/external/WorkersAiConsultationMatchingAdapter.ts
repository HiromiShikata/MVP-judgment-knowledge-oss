import type { ConsultationMatchingPort } from "../../domain/usecase/adapter-interface/ports.js";
import {
  AiDailyLimitExceededError,
  nextUtcMidnight,
} from "./AiDailyLimitExceededError.js";
import {
  matchingSystemInstruction,
  workersAiMatchingAddition,
} from "./sharedJudgmentInstructions.js";
import {
  gemmaModel,
  readWorkersAiResponse,
  type WorkersAiBinding,
} from "./WorkersAiClient.js";
import { errorName } from "./WorkersAiDocumentExtractionAdapter.js";

type UsageRepository = {
  reserve(input: {
    kind: "consultation" | "extraction";
    limit: number;
    now: Date;
  }): Promise<boolean>;
};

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

export class WorkersAiConsultationMatchingAdapter
  implements ConsultationMatchingPort
{
  constructor(
    private readonly options: {
      ai: WorkersAiBinding;
      usageRepository: UsageRepository;
      dailyLimit: number;
      now: () => Date;
    },
  ) {}

  async rankJudgmentCases(
    input: Parameters<ConsultationMatchingPort["rankJudgmentCases"]>[0],
  ) {
    const attachments = input.attachments ?? [];
    const csvText = attachments
      .filter((attachment) => attachment.kind === "csv")
      .map(
        (attachment) => `\n\nfile: ${attachment.fileName}\n${attachment.text}`,
      )
      .join("");
    const content = [
      { type: "text", text: input.situation + csvText },
      ...attachments
        .filter((attachment) => attachment.kind === "image")
        .map((attachment) => ({
          type: "image_url",
          image_url: {
            url: `data:${attachment.mediaType};base64,${base64(attachment.data)}`,
          },
        })),
    ];
    const request = {
      messages: [
        {
          role: "system",
          content: `${matchingSystemInstruction}\n${JSON.stringify(input.candidates)}\n${workersAiMatchingAddition}`,
        },
        { role: "user", content },
      ],
      max_tokens: 800,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: "json_object" },
    };
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const now = this.options.now();
      if (
        !(await this.options.usageRepository.reserve({
          kind: "consultation",
          limit: this.options.dailyLimit,
          now,
        }))
      )
        throw new AiDailyLimitExceededError(nextUtcMidnight(now));
      const response = await this.options.ai.run(gemmaModel, request);
      try {
        const value = readWorkersAiResponse(response);
        if (isEmptyObject(value)) return [];
        if (!isRecord(value) || !Array.isArray(value.matches))
          throw new Error("matches must be an array");
        const allowed = new Set(
          input.candidates.map((candidate) => candidate.id),
        );
        const seen = new Set<string>();
        const results: { id: string; similarity: string }[] = [];
        for (const [index, valueMatch] of value.matches.entries()) {
          if (!isMatchRecord(valueMatch))
            throw new Error("match fields must be strings");
          const match = valueMatch;
          const similarity = match.similarity.trim();
          if (!allowed.has(match.id)) {
            console.warn("Discarded matching result: unknown id", index);
            continue;
          }
          if (seen.has(match.id)) {
            console.warn("Discarded matching result: duplicate", index);
            continue;
          }
          if (similarity.length === 0) {
            console.warn(
              "Discarded matching result: invalid explanation",
              index,
            );
            continue;
          }
          if (Array.from(similarity).length > 60) {
            console.warn(
              "Discarded matching result: over-length explanation",
              index,
            );
            continue;
          }
          seen.add(match.id);
          if (results.length >= input.limit) {
            console.warn("Discarded matching result: over-limit item", index);
            continue;
          }
          results.push({ id: match.id, similarity: match.similarity });
        }
        return results;
      } catch (error) {
        lastError = error;
        if (attempt < 1)
          console.warn(
            "Workers AI attempt failed, retrying:",
            errorName(error),
          );
      }
    }
    throw new Error(
      `Invalid matching JSON: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      { cause: lastError },
    );
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isMatchRecord = (
  value: unknown,
): value is { id: string; similarity: string } =>
  isRecord(value) &&
  typeof value.id === "string" &&
  typeof value.similarity === "string";
const isEmptyObject = (value: unknown) =>
  isRecord(value) && Object.keys(value).length === 0;
