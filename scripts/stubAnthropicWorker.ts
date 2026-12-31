import type { ExecutionContext } from "hono";
import questionText from "../data/demo/question.txt?raw";
import recordedAnswer from "../data/demo/recorded-answer.json";
import seedCases from "../data/seed/judgment-cases.json";
import { createApp } from "../src/adapter/endpoint/rest/createApp.js";
import {
  createD1Dependencies,
  type WorkerEnv,
} from "../src/adapter/repository/createD1Dependencies.js";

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
const extraction = {
  async extractJudgmentCases() {
    return [];
  },
};
let application: ReturnType<typeof createApp> | null = null;
export default {
  fetch(request: Request, env: WorkerEnv, context: ExecutionContext) {
    application ??= createApp(
      createD1Dependencies(env, {
        consultationMatching: matching,
        documentExtraction: extraction,
      }),
    );
    return application.fetch(request, env, context);
  },
};
