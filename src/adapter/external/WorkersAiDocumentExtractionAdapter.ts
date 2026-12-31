import type {
  DocumentExtractionPort,
  ExtractedJudgmentCase,
} from "../../domain/usecase/adapter-interface/ports.js";
import {
  AiDailyLimitExceededError,
  nextUtcMidnight,
} from "./AiDailyLimitExceededError.js";
import { validateDocumentUrl } from "./documentUrlPolicy.js";
import {
  extractionInstruction,
  extractionResponseKey,
} from "./sharedJudgmentInstructions.js";
import {
  gemmaModel,
  readWorkersAiResponse,
  type WorkersAiBinding,
} from "./WorkersAiClient.js";

export const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown error";

type UsageRepository = {
  reserve(input: {
    kind: "consultation" | "extraction";
    limit: number;
    now: Date;
  }): Promise<boolean>;
};

export class WorkersAiDocumentExtractionAdapter
  implements DocumentExtractionPort
{
  constructor(
    private readonly options: {
      ai: WorkersAiBinding;
      usageRepository: UsageRepository;
      dailyLimit: number;
      now: () => Date;
      fetch?: typeof globalThis.fetch;
    },
  ) {}

  async extractJudgmentCases(
    input: Parameters<DocumentExtractionPort["extractJudgmentCases"]>[0],
  ): Promise<ExtractedJudgmentCase[]> {
    const firstNow = this.options.now();
    if (
      !(await this.options.usageRepository.reserve({
        kind: "extraction",
        limit: this.options.dailyLimit,
        now: firstNow,
      }))
    )
      throw new AiDailyLimitExceededError(nextUtcMidnight(firstNow));
    const text = await this.readSource(input);
    const request = {
      messages: [
        { role: "system", content: extractionInstruction },
        { role: "user", content: `資料名: ${input.title}\n${text}` },
      ],
      max_tokens: 4000,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: "json_object" },
    };
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (attempt > 0) {
        const now = this.options.now();
        if (
          !(await this.options.usageRepository.reserve({
            kind: "extraction",
            limit: this.options.dailyLimit,
            now,
          }))
        )
          throw new AiDailyLimitExceededError(nextUtcMidnight(now));
      }
      const response = await this.options.ai.run(gemmaModel, request);
      try {
        const value = readWorkersAiResponse(response);
        if (isEmptyObject(value)) return [];
        if (!isRecord(value) || !Array.isArray(value[extractionResponseKey]))
          throw new Error("cases must be an array");
        const results: ExtractedJudgmentCase[] = [];
        for (const [index, item] of value[extractionResponseKey].entries()) {
          if (!isRecord(item)) {
            console.warn("Discarded extraction result: invalid item", index);
            continue;
          }
          const normalized = normalizeCase(item);
          if (!isValidCase(normalized)) {
            console.warn("Discarded extraction result: invalid item", index);
            continue;
          }
          const quote = matchQuote(text, normalized.quote);
          if (quote === null) {
            console.warn(
              "Discarded extraction result: quote not found in source",
              index,
            );
            continue;
          }
          results.push({ ...normalized, quote });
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
      `Invalid extraction JSON: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
      { cause: lastError },
    );
  }

  private async readSource(input: {
    title: string;
    source: { kind: "pdf"; data: Uint8Array } | { kind: "url"; url: string };
  }): Promise<string> {
    if (input.source.kind === "pdf")
      return this.convertPdf(input.title, input.source.data);
    let url = input.source.url;
    validateDocumentUrl(url);
    let response: Response;
    let redirects = 0;
    while (true) {
      response = await (this.options.fetch ?? globalThis.fetch)(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
      });
      const location = response.headers.get("location");
      if (![301, 302, 303, 307, 308].includes(response.status) || !location)
        break;
      if (redirects >= 3)
        throw new Error("Document URL not allowed: too many redirects");
      try {
        url = new URL(location, url).href;
      } catch {
        throw new Error("Document URL not allowed: invalid URL");
      }
      validateDocumentUrl(url);
      redirects += 1;
    }
    if (!response.ok) throw new Error(`fetch failed: ${response.status}`);
    const contentType =
      response.headers.get("content-type")?.toLowerCase() ?? "";
    const maximumBytes = 10485760;
    const contentLength = Number(response.headers.get("content-length"));
    if (contentLength > maximumBytes)
      throw new Error(`Document too large: exceeds ${maximumBytes} bytes`);
    const chunks: Uint8Array[] = [];
    let byteCount = 0;
    if (response.body) {
      const reader = response.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          byteCount += value.byteLength;
          if (byteCount > maximumBytes) {
            await reader.cancel();
            throw new Error(
              `Document too large: exceeds ${maximumBytes} bytes`,
            );
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    const bytes = new Uint8Array(byteCount);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    if (contentType.includes("application/pdf"))
      return this.convertPdf(input.title, bytes);
    const body = new TextDecoder().decode(bytes);
    return contentType.includes("text/html")
      ? body
          .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
          .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
          .replace(/<[^>]*>/g, "")
      : body;
  }

  private async convertPdf(title: string, data: Uint8Array): Promise<string> {
    const result = await this.options.ai.toMarkdown([
      {
        name: `${title}.pdf`,
        blob: new Blob([new Uint8Array(data).buffer as ArrayBuffer], {
          type: "application/pdf",
        }),
      },
    ]);
    const first = result[0];
    if (!first || first.format === "error" || first.data === undefined)
      throw new Error(`toMarkdown failed: ${first?.error ?? "missing data"}`);
    return first.data;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isEmptyObject = (value: unknown) =>
  isRecord(value) && Object.keys(value).length === 0;
const isValidCase = (
  value: Record<string, unknown>,
): value is ExtractedJudgmentCase =>
  typeof value.situation === "string" &&
  typeof value.decision === "string" &&
  typeof value.reason === "string" &&
  typeof value.quote === "string" &&
  value.quote.length > 0 &&
  typeof value.page === "number" &&
  Number.isInteger(value.page) &&
  value.page > 0 &&
  Array.isArray(value.criteria) &&
  value.criteria.every((criterion) => typeof criterion === "string") &&
  Array.isArray(value.deciders) &&
  value.deciders.every(
    (decider) =>
      isRecord(decider) &&
      typeof decider.name === "string" &&
      typeof decider.organization === "string",
  );

const normalizeCase = (
  value: Record<string, unknown>,
): Record<string, unknown> => {
  const decider = (item: unknown) =>
    typeof item === "string" ? { name: item, organization: "" } : item;
  return {
    ...value,
    reason: value.reason ?? "",
    criteria: value.criteria ?? [],
    deciders:
      typeof value.deciders === "string"
        ? [decider(value.deciders)]
        : Array.isArray(value.deciders)
          ? value.deciders.map(decider)
          : (value.deciders ?? []),
  };
};

const matchQuote = (text: string, quote: string): string | null => {
  const words = quote.trim().split(/\s+/);
  if (!words[0]) return null;
  const pattern = words
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  return text.match(new RegExp(pattern))?.[0] ?? null;
};
