import Anthropic from "@anthropic-ai/sdk";
import type { AnthropicMessagesClient } from "./AnthropicDocumentExtractionAdapter.js";

export const createAnthropicMessagesClient = (
  apiKey: string,
): AnthropicMessagesClient => {
  const client = new Anthropic({ apiKey });
  return {
    async createMessage(parameters) {
      const message = await client.beta.messages
        .stream(
          parameters as unknown as Parameters<
            typeof client.beta.messages.stream
          >[0],
        )
        .finalMessage();
      return {
        stop_reason: message.stop_reason,
        content: message.content.map((block) => ({
          type: block.type,
          ...(block.type === "text" ? { text: block.text } : {}),
        })),
      };
    },
  };
};
