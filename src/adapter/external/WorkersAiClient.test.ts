import { describe, expect, it } from "vitest";
import { readWorkersAiResponse } from "./WorkersAiClient.js";

const chatCompletion = (content: string) => ({
  id: "chatcmpl-x",
  object: "chat.completion",
  model: "@cf/google/gemma-4-26b-a4b-it",
  choices: [
    {
      index: 0,
      message: { role: "assistant", content },
      finish_reason: "stop",
    },
  ],
  usage: {
    prompt_tokens: 3098,
    completion_tokens: 5,
    total_tokens: 3103,
    neurons: 28.29,
  },
});

describe("readWorkersAiResponse", () => {
  it("parses the real chat-completion reply", () => {
    const expected = {
      matches: [
        {
          id: "case-16",
          similarity: "可用性を確保する判断だった",
          criteria: ["可用性確保"],
        },
      ],
    };
    expect(
      readWorkersAiResponse(chatCompletion(JSON.stringify(expected))),
    ).toEqual(expected);
  });

  it("parses the legacy response string", () => {
    expect(readWorkersAiResponse({ response: '{"matches":[]}' })).toEqual({
      matches: [],
    });
  });

  it("preserves an empty object", () => {
    expect(readWorkersAiResponse({})).toEqual({});
  });

  it("throws SyntaxError for invalid chat-completion content", () => {
    expect(() => readWorkersAiResponse(chatCompletion("not-json"))).toThrow(
      SyntaxError,
    );
  });
});
