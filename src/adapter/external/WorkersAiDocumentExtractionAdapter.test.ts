import { describe, expect, it, vi } from "vitest";
import { extractionInstruction as exportedExtractionInstruction } from "./sharedJudgmentInstructions.js";
import { WorkersAiDocumentExtractionAdapter } from "./WorkersAiDocumentExtractionAdapter.js";

const extractionInstruction =
  "判断事例を次の JSON 形式だけで抽出してください。";

const validCase = {
  situation: "状況",
  decision: "判断",
  reason: "理由",
  page: 2,
  quote: "重要な引用",
  criteria: ["安全性"],
  deciders: [{ name: "佐藤", organization: "開発課" }],
};

const createAdapter = (
  response: unknown,
  options: { reserved?: boolean; fetch?: typeof globalThis.fetch } = {},
) => {
  const run = vi.fn().mockResolvedValue(response);
  const toMarkdown = vi
    .fn()
    .mockResolvedValue([
      { name: "資料.pdf", format: "markdown", data: "重要な引用" },
    ]);
  const reserve = vi.fn(async () => options.reserved ?? true);
  const fetch = options.fetch ?? vi.fn();
  const adapter = new WorkersAiDocumentExtractionAdapter({
    ai: { run, toMarkdown },
    usageRepository: { reserve },
    dailyLimit: 3,
    now: () => new Date("2026-12-30T12:00:00Z"),
    fetch,
  });
  return { adapter, run, toMarkdown, reserve, fetch };
};

describe("WorkersAiDocumentExtractionAdapter", () => {
  it("normalizes null fields and a string decider in a chat completion", async () => {
    const item = {
      situation: "s",
      decision: "d",
      reason: null,
      page: 1,
      quote: "q",
      criteria: null,
      deciders: "判断者名",
    };
    const { adapter, toMarkdown } = createAdapter({
      choices: [{ message: { content: JSON.stringify({ cases: [item] }) } }],
    });
    toMarkdown.mockResolvedValue([
      { name: "資料.pdf", format: "markdown", data: "q" },
    ]);
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([
      {
        ...item,
        reason: "",
        criteria: [],
        deciders: [{ name: "判断者名", organization: "" }],
      },
    ]);
  });

  it.each([
    { name: "omitted", fields: {} },
    { name: "null", fields: { deciders: null } },
  ])("keeps a case with $name deciders", async ({ fields }) => {
    const item = {
      situation: "状況",
      decision: "判断",
      reason: "理由",
      criteria: ["安全性"],
      quote: "重要な引用",
      page: 1,
      ...fields,
    };
    const { adapter } = createAdapter({
      choices: [{ message: { content: JSON.stringify({ cases: [item] }) } }],
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([{ ...item, deciders: [] }]);
  });

  it("keeps a case with omitted reason and criteria", async () => {
    const item = {
      situation: "状況",
      decision: "判断",
      quote: "重要な引用",
      page: 1,
      deciders: [],
    };
    const { adapter } = createAdapter({
      choices: [{ message: { content: JSON.stringify({ cases: [item] }) } }],
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([{ ...item, reason: "", criteria: [] }]);
  });

  it("preserves the source quote when AI whitespace differs", async () => {
    const sourceQuote = "判断の理由は\n可用性です。";
    const item = { ...validCase, quote: "判断の理由は 可用性です。" };
    const { adapter, toMarkdown } = createAdapter(
      JSON.stringify({ cases: [item] }),
    );
    toMarkdown.mockResolvedValue([
      { name: "資料.pdf", format: "markdown", data: sourceQuote },
    ]);
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([{ ...item, quote: sourceQuote }]);
  });

  it("describes the decider object in the extraction instruction", () => {
    expect(exportedExtractionInstruction).toContain(
      '"deciders":[{"name":"判断者名","organization":"組織名"}]',
    );
  });

  it("uses zero temperature for extraction", async () => {
    const { adapter, run } = createAdapter(
      JSON.stringify({ cases: [validCase] }),
    );
    await adapter.extractJudgmentCases({
      title: "資料",
      source: { kind: "pdf", data: new Uint8Array() },
    });
    expect(run.mock.calls[0]?.[1]).toHaveProperty("temperature", 0);
  });

  it("extracts a case from the real chat-completion reply", async () => {
    const { adapter } = createAdapter({
      id: "chatcmpl-x",
      object: "chat.completion",
      model: "@cf/google/gemma-4-26b-a4b-it",
      choices: [
        {
          index: 0,
          message: {
            role: "assistant",
            content: JSON.stringify({ cases: [validCase] }),
          },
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
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([validCase]);
  });

  it("treats a plain empty object as no cases", async () => {
    const { adapter, run } = createAdapter({});
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([]);
    expect(run).toHaveBeenCalledOnce();
  });

  it("converts a PDF with toMarkdown and sends the markdown to extraction", async () => {
    const { adapter, run, toMarkdown, reserve } = createAdapter(
      JSON.stringify({ cases: [validCase] }),
    );
    const data = new Uint8Array([1, 2]);

    await expect(
      adapter.extractJudgmentCases({
        title: "制御判断集",
        source: { kind: "pdf", data },
      }),
    ).resolves.toEqual([validCase]);
    expect(toMarkdown).toHaveBeenCalledWith([
      { name: "制御判断集.pdf", blob: expect.any(Blob) },
    ]);
    const markdownFiles = toMarkdown.mock.calls[0]?.[0];
    expect(markdownFiles).toBeDefined();
    expect((markdownFiles as { blob: Blob }[])[0].blob.type).toBe(
      "application/pdf",
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledWith({
      kind: "extraction",
      limit: 3,
      now: new Date("2026-12-30T12:00:00Z"),
    });
    const request = run.mock.calls[0]?.[1] as {
      messages: { role: string; content: string }[];
    };
    expect(request.messages[0]?.role).toBe("system");
    expect(request.messages[0]?.content.startsWith(extractionInstruction)).toBe(
      true,
    );
    expect(request.messages[1]?.content).toContain("重要な引用");
  });

  it.each(["https", "http"])(
    "fetches PDF and HTML %s URLs with the required source normalization",
    async (scheme) => {
      const cases = [
        {
          name: "PDF URL",
          contentType: "application/pdf; charset=binary",
          body: new Uint8Array([3, 4]),
          expectedMarkdown: true,
        },
        {
          name: "HTML URL",
          contentType: "text/html",
          body: "<html><style>.x{}</style><script>drop()</script><p>重要な引用</p></html>",
          expectedMarkdown: false,
        },
        {
          name: "plain text URL",
          contentType: "text/plain",
          body: "重要な引用",
          expectedMarkdown: false,
        },
      ];

      for (const testCase of cases) {
        const response = new Response(testCase.body, {
          status: 200,
          headers: { "content-type": testCase.contentType },
        });
        const fetch = vi.fn().mockResolvedValue(response);
        const { adapter, toMarkdown, run } = createAdapter(
          JSON.stringify({ cases: [validCase] }),
          { fetch },
        );

        await adapter.extractJudgmentCases({
          title: testCase.name,
          source: { kind: "url", url: `${scheme}://example.test/source` },
        });
        expect(fetch.mock.calls[0]?.[0]).toBe(
          `${scheme}://example.test/source`,
        );
        expect(toMarkdown).toHaveBeenCalledTimes(
          testCase.expectedMarkdown ? 1 : 0,
        );
        expect(run.mock.calls[0]?.[1]).toEqual(
          expect.objectContaining({
            messages: expect.arrayContaining([
              expect.objectContaining({
                content: expect.stringContaining("重要な引用"),
              }),
            ]),
          }),
        );
      }
    },
  );

  it.each([
    "http://localhost/",
    "http://10.0.0.1/",
    "ftp://example.test/a",
    "file:///etc/passwd",
    "https://localhost/a",
    "https://127.0.0.1/a",
    "https://10.0.0.5/a",
    "https://172.16.4.2/a",
    "https://192.168.1.1/a",
    "https://169.254.169.254/latest/meta-data",
    "https://[::1]/a",
    "https://[fc00::1]/a",
    "https://[::ffff:127.0.0.1]/a",
    "https://[::ffff:169.254.169.254]/a",
    "https://[::ffff:10.0.0.1]/a",
    "https://[0:0:0:0:0:ffff:7f00:1]/a",
    "https://0.0.0.0/a",
    "https://foo.localhost/a",
    "https://printer.local/a",
    "not a url",
  ])("rejects unsafe document URL %s before fetching", async (url) => {
    const fetch = vi.fn().mockResolvedValue(new Response("重要な引用"));
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    const result = adapter.extractJudgmentCases({
      title: "資料",
      source: { kind: "url", url },
    });
    const error = await result.then(
      () => null,
      (reason: unknown) => reason,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/^Document URL not allowed/);
  });

  it("fetches a permitted IPv6 document URL", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("重要な引用"));
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    const url = "https://[2001:db8::1]/a";
    await adapter.extractJudgmentCases({
      title: "資料",
      source: { kind: "url", url },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe(url);
  });

  it("rejects an unsafe redirect without fetching its target", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: "http://127.0.0.1/secret" },
      }),
    );
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: "https://example.test/source" },
      }),
    ).rejects.toThrow(/^Document URL not allowed/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("follows a permitted redirect and extracts the final document", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://example.test/final" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("重要な引用", {
          headers: { "content-type": "text/plain" },
        }),
      );
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: "https://example.test/source" },
      }),
    ).resolves.toEqual([validCase]);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]?.[0]).toBe("https://example.test/final");
  });

  it("rejects more than three redirects", async () => {
    const fetch = vi.fn();
    for (let index = 0; index < 4; index++) {
      fetch.mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: `https://example.test/loop-${index}` },
        }),
      );
    }
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: "https://example.test/source" },
      }),
    ).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["https", "content-length"],
    ["https", "streamed body"],
    ["http", "content-length"],
    ["http", "streamed body"],
  ])("rejects a %s document exceeding 10 MiB via %s", async (scheme, kind) => {
    const response =
      kind === "content-length"
        ? new Response("small", { headers: { "content-length": "10485761" } })
        : new Response(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]));
    const fetch = vi.fn().mockResolvedValue(response);
    const { adapter } = createAdapter(JSON.stringify({ cases: [] }), {
      fetch,
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: `${scheme}://example.test/source` },
      }),
    ).rejects.toThrow(/too large/i);
  });

  it.each(["https", "http"])(
    "aborts a slow %s document fetch",
    async (scheme) => {
      vi.useFakeTimers();
      const timeout = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation((milliseconds) => {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), milliseconds);
          return controller.signal;
        });
      try {
        const fetch = vi.fn(
          (_url: string, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () =>
                reject(new Error("fetch aborted")),
              );
            }),
        );
        const { adapter } = createAdapter(JSON.stringify({ cases: [] }), {
          fetch,
        });
        const result = adapter.extractJudgmentCases({
          title: "Sample document",
          source: { kind: "url", url: `${scheme}://example.test/source` },
        });
        // Attach a handler immediately, but do not await the pending fetch.
        void result.catch(() => {});
        await Promise.resolve();
        if (fetch.mock.calls.length === 0) await result;
        expect(fetch).toHaveBeenCalledOnce();
        expect(timeout).toHaveBeenCalledWith(15000);
        const signal = fetch.mock.calls[0]?.[1]?.signal;
        expect(signal).toBeInstanceOf(AbortSignal);
        expect(signal?.aborted).toBe(false);
        vi.advanceTimersByTime(14999);
        expect(signal?.aborted).toBe(false);
        vi.advanceTimersByTime(1);
        expect(signal?.aborted).toBe(true);
        await expect(result).rejects.toThrow("fetch aborted");
      } finally {
        timeout.mockRestore();
        vi.useRealTimers();
      }
    },
  );

  it("fetches with an abort signal and manual redirect handling", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response("重要な引用"));
    const { adapter } = createAdapter(JSON.stringify({ cases: [validCase] }), {
      fetch,
    });
    await adapter.extractJudgmentCases({
      title: "資料",
      source: { kind: "url", url: "https://example.test/source" },
    });
    expect(fetch.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        redirect: "manual",
      }),
    );
  });

  it("rejects non-success URL responses and toMarkdown errors", async () => {
    const failedFetch = vi
      .fn()
      .mockResolvedValue(new Response("no", { status: 503 }));
    await expect(
      createAdapter(JSON.stringify({ cases: [] }), {
        fetch: failedFetch,
      }).adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "url", url: "https://example.test" },
      }),
    ).rejects.toThrow();

    const toMarkdown = vi
      .fn()
      .mockResolvedValue([
        { name: "資料.pdf", format: "error", error: "失敗" },
      ]);
    const errorAdapter = new WorkersAiDocumentExtractionAdapter({
      ai: { run: vi.fn(), toMarkdown },
      usageRepository: { reserve: vi.fn(async () => true) },
      dailyLimit: 1,
      now: () => new Date("2026-12-30T12:00:00Z"),
      fetch: vi.fn(),
    });
    await expect(
      errorAdapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).rejects.toThrow("toMarkdown failed");
  });

  it("retries invalid extraction JSON, filters quotes, and rejects a second invalid response", async () => {
    const invalidCases = ["not-json", JSON.stringify([])];
    for (const response of invalidCases) {
      const { adapter, run, reserve } = createAdapter(response);
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "pdf", data: new Uint8Array() },
        }),
      ).rejects.toThrow("Invalid extraction JSON");
      expect(run).toHaveBeenCalledTimes(2);
      expect(reserve).toHaveBeenCalledTimes(2);
    }

    const filtered = createAdapter(
      JSON.stringify({
        cases: [validCase, { ...validCase, quote: "本文にない引用" }],
      }),
    );
    await expect(
      filtered.adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([validCase]);
  });

  it("treats an empty extraction reply as no match without retry", async () => {
    const { adapter, run } = createAdapter({
      choices: [{ message: { content: "{}" } }],
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("logs the first failed attempt before returning the retry result", async () => {
    const { adapter, run } = createAdapter(
      JSON.stringify({ cases: [validCase] }),
    );
    run
      .mockReset()
      .mockResolvedValueOnce("not-json")
      .mockResolvedValue(JSON.stringify({ cases: [validCase] }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "pdf", data: new Uint8Array() },
        }),
      ).resolves.toEqual([validCase]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "Workers AI attempt failed, retrying:",
        "SyntaxError",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("logs the first failure and preserves the last failure as the final cause", async () => {
    const lastInvalidResponse = "also-not-json";
    let expectedLastError: Error | undefined;
    try {
      JSON.parse(lastInvalidResponse);
    } catch (error) {
      expectedLastError = error as Error;
    }
    const { adapter, run } = createAdapter(
      JSON.stringify({ cases: [validCase] }),
    );
    run
      .mockReset()
      .mockResolvedValueOnce("not-json")
      .mockResolvedValue(lastInvalidResponse);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const result = adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      });
      await expect(result).rejects.toMatchObject({
        message: expect.stringContaining("Invalid extraction JSON"),
        cause: expect.any(Error),
      });
      await expect(result).rejects.toMatchObject({
        cause: expect.objectContaining({ message: expectedLastError?.message }),
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "Workers AI attempt failed, retrying:",
        "SyntaxError",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("logs a quote not found in the source when it discards the case", async () => {
    const { adapter } = createAdapter(
      JSON.stringify({ cases: [{ ...validCase, quote: "本文にない引用" }] }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "pdf", data: new Uint8Array() },
        }),
      ).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded extraction result: quote not found in source",
        0,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["本文にない引用", "状況", "判断", "理由", "佐藤"].some((text) =>
                argument.includes(text),
              ),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("keeps every valid extracted case without a cap", async () => {
    const cases = Array.from({ length: 11 }, (_, index) => ({
      ...validCase,
      situation: `状況${index}`,
    }));
    const { adapter } = createAdapter(JSON.stringify({ cases }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "pdf", data: new Uint8Array() },
        }),
      ).resolves.toHaveLength(11);
      expect(warn).not.toHaveBeenCalledWith(
        "Discarded extraction result: over-limit item",
        10,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["状況10", "重要な引用", "判断", "理由", "佐藤"].some((text) =>
                argument.includes(text),
              ),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it("does not retry or re-reserve when the extraction AI call rejects", async () => {
    const bindingError = new Error("binding down");
    const { adapter, run, reserve } = createAdapter(
      JSON.stringify({ cases: [validCase] }),
    );
    run.mockReset().mockRejectedValue(bindingError);

    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).rejects.toBe(bindingError);
    expect(run).toHaveBeenCalledTimes(1);
    expect(reserve).toHaveBeenCalledTimes(1);
  });

  it("logs only the reason and index for an invalid extraction item", async () => {
    const invalidItem = { ...validCase, page: "2" };
    const { adapter } = createAdapter(
      JSON.stringify({ cases: [invalidItem, validCase] }),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await expect(
        adapter.extractJudgmentCases({
          title: "資料",
          source: { kind: "pdf", data: new Uint8Array() },
        }),
      ).resolves.toEqual([validCase]);
      expect(warn).toHaveBeenCalledWith(
        "Discarded extraction result: invalid item",
        0,
      );
      expect(
        warn.mock.calls
          .flat()
          .some(
            (argument) =>
              typeof argument === "string" &&
              ["重要な引用", "状況", "判断", "理由", "佐藤"].some((text) =>
                argument.includes(text),
              ),
          ),
      ).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    { name: "wrong page type", item: { ...validCase, page: "2" } },
    {
      name: "wrong criteria item type",
      item: { ...validCase, criteria: ["ok", 1] },
    },
    {
      name: "wrong decider field type",
      item: { ...validCase, deciders: [{ name: "佐藤", organization: 1 }] },
    },
  ])("drops extraction items with $name without retry", async ({ item }) => {
    const { adapter, run } = createAdapter(
      JSON.stringify({ cases: [item, validCase] }),
    );

    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([validCase]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("accepts an object extraction response when cases is an array", async () => {
    const { adapter, run } = createAdapter({
      response: { cases: [validCase] },
    });
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).resolves.toEqual([validCase]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("throws the daily limit error without calling toMarkdown or run", async () => {
    const { adapter, run, toMarkdown, reserve } = createAdapter(
      JSON.stringify({ cases: [] }),
      { reserved: false },
    );
    await expect(
      adapter.extractJudgmentCases({
        title: "資料",
        source: { kind: "pdf", data: new Uint8Array() },
      }),
    ).rejects.toMatchObject({ name: "AiDailyLimitExceededError" });
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(toMarkdown).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
