export const gemmaModel = "@cf/google/gemma-4-26b-a4b-it";

export type WorkersAiBinding = {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
  toMarkdown(files: { name: string; blob: Blob }[]): Promise<
    {
      name: string;
      format: "markdown" | "text" | "error";
      data?: string;
      error?: string;
    }[]
  >;
};

export const readWorkersAiResponse = (response: unknown): unknown => {
  if (
    typeof response === "object" &&
    response !== null &&
    "choices" in response
  ) {
    const choices = response.choices;
    if (Array.isArray(choices)) {
      const content = choices[0]?.message?.content;
      if (typeof content === "string") return JSON.parse(content);
    }
  }
  const value =
    typeof response === "object" && response !== null && "response" in response
      ? (response as { response: unknown }).response
      : response;
  if (typeof value !== "string") return value;
  return JSON.parse(value);
};
