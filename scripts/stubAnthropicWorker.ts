import type { ExecutionContext } from "hono";
import questionText from "../data/demo/question.txt?raw";
import recordedAnswer from "../data/demo/recorded-answer.json";
import seedCases from "../data/seed/judgment-cases.json";
import { createApp } from "../src/adapter/endpoint/rest/createApp.js";
import {
  AiDailyLimitExceededError,
  nextUtcMidnight,
} from "../src/adapter/external/AiDailyLimitExceededError.js";
import {
  createD1Dependencies,
  defaultAiDailyExtractionLimit,
  parseAiDailyLimit,
  type WorkerEnv,
} from "../src/adapter/repository/createD1Dependencies.js";
import { D1AiUsageRepository } from "../src/adapter/repository/D1AiUsageRepository.js";

const matching = {
  async rankJudgmentCases(
    input: Parameters<
      NonNullable<
        ReturnType<typeof createD1Dependencies>["consultationMatching"]
      >["rankJudgmentCases"]
    >[0],
  ) {
    const demoQuestion = questionText.trim();
    if (input.situation.trim() === demoQuestion) {
      const seventhSituation = seedCases[6]?.situation;
      const seventhCandidate = input.candidates.find(
        (candidate) => candidate.situation === seventhSituation,
      );
      return recordedAnswer.matches
        .map((match) =>
          match.id === "7" && seventhCandidate
            ? { id: seventhCandidate.id, similarity: match.similarity }
            : match,
        )
        .filter((match) =>
          input.candidates.some((candidate) => candidate.id === match.id),
        )
        .slice(0, input.limit);
    }
    return input.candidates
      .filter((candidate) =>
        `${candidate.situation}${candidate.decision}${candidate.reason}`.includes(
          input.situation,
        ),
      )
      .slice(0, input.limit)
      .map((candidate) => ({
        id: candidate.id,
        similarity: "状況の記述が重なる点が同じ。",
      }));
  },
};
const createExtraction = (env: WorkerEnv) => {
  const usageRepository = new D1AiUsageRepository(env.DB);
  const dailyLimit = parseAiDailyLimit(
    "AI_DAILY_EXTRACTION_LIMIT",
    env.AI_DAILY_EXTRACTION_LIMIT,
    defaultAiDailyExtractionLimit,
  );
  return {
    async extractJudgmentCases(input: { title: string }) {
      const now = new Date();
      if (
        !(await usageRepository.reserve({
          kind: "extraction",
          limit: dailyLimit,
          now,
        }))
      )
        throw new AiDailyLimitExceededError(nextUtcMidnight(now));
      if (input.title.includes("E2E判断なし")) return [];
      const key = input.title;
      if (key.includes("E2E組織のみ"))
        return [
          {
            situation: `${key}: 組織だけの状況`,
            decision: `${key}: 組織だけの判断`,
            reason: `${key}: 理由`,
            page: 1,
            quote: `${key}: 引用`,
            criteria: [],
            deciders: [{ name: "", organization: "開発" }],
          },
        ];
      if (key.includes("E2E同名判断") || key.includes("E2E同名表示"))
        return [
          {
            situation: `${key}: 同名`,
            decision: `${key}: 同名の判断`,
            reason: `${key}: 同名の理由`,
            page: 1,
            quote: `${key}: 同名の引用`,
            criteria: [],
            deciders: [
              { name: "E2E同名の組織", organization: "E2E同名の組織" },
            ],
          },
        ];
      if (key.includes("E2E判断3種") || key.includes("E2E表示3種"))
        return [
          {
            situation: `${key}: 判断者なし`,
            decision: `${key}: 判断者なしの判断`,
            reason: "",
            page: 1,
            quote: `${key}: 判断者なしの引用`,
            criteria: [],
            deciders: [],
          },
          {
            situation: `${key}: 組織なし`,
            decision: `${key}: 組織なしの判断`,
            reason: `${key}: 組織なしの理由`,
            page: 2,
            quote: `${key}: 組織なしの引用`,
            criteria: [],
            deciders: [{ name: `${key}: 組織なしの判断者`, organization: "" }],
          },
          {
            situation: `${key}: 組織あり`,
            decision: `${key}: 組織ありの判断`,
            reason: `${key}: 組織ありの理由`,
            page: 3,
            quote: `${key}: 組織ありの引用`,
            criteria: [],
            deciders: [
              {
                name: `${key}: 組織ありの判断者`,
                organization: "E2E判断3種の組織",
              },
            ],
          },
        ];
      if (!input.title.includes("E2E抽出専用")) return [];
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return [
        {
          situation: "抽出状況",
          decision: "抽出判断",
          reason: "抽出理由",
          page: 1,
          quote: "抽出原文の引用",
          criteria: [],
          deciders: [{ name: "抽出者", organization: "E2E抽出専用組織" }],
        },
      ];
    },
  };
};
let application: ReturnType<typeof createApp> | null = null;
export default {
  fetch(request: Request, env: WorkerEnv, context: ExecutionContext) {
    application ??= createApp(
      createD1Dependencies(env, {
        consultationMatching: matching,
        documentExtraction: createExtraction(env),
      }),
    );
    return application.fetch(request, env, context);
  },
};
