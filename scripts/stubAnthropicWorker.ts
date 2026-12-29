import type { ExecutionContext } from "hono";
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
    return input.candidates
      .filter((candidate) =>
        `${candidate.situation}${candidate.decision}${candidate.reason}`.includes(
          input.situation,
        ),
      )
      .slice(0, input.limit)
      .map((candidate) => candidate.id);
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
