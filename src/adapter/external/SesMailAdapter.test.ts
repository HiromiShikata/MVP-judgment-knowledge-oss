import { afterEach, describe, expect, it, vi } from "vitest";
import { SesMailAdapter, sesMailConfigFromEnv } from "./SesMailAdapter.js";

const secretAccessKey = "test-secret-access-key-value";
const config = {
  region: "ap-northeast-1",
  accessKeyId: "AKIATESTACCESSKEY",
  secretAccessKey,
  fromAddress: "noreply@example.test",
  endpointUrl: null,
};
const message = {
  to: "recipient@example.test",
  subject: "件名",
  text: "本文",
};

type CapturedRequest = {
  url: string;
  method: string;
  headers: Headers;
  body: string;
};

const stubFetch = (response: Response) => {
  const calls: CapturedRequest[] = [];
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      calls.push({
        url: request.url,
        method: request.method,
        headers: request.headers,
        body: await request.text(),
      });
      return response;
    },
  );
  return calls;
};

describe("SesMailAdapter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts a SES v2 SendEmail request signed for SES in the configured region", async () => {
    const calls = stubFetch(new Response("{}", { status: 200 }));
    await new SesMailAdapter(config).send(message);
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url).toBe(
      "https://email.ap-northeast-1.amazonaws.com/v2/email/outbound-emails",
    );
    expect(call.method).toBe("POST");
    expect(call.headers.get("authorization")).toContain(
      "/ap-northeast-1/ses/aws4_request",
    );
    expect(JSON.parse(call.body)).toEqual({
      FromEmailAddress: "noreply@example.test",
      Destination: { ToAddresses: ["recipient@example.test"] },
      Content: {
        Simple: {
          Subject: { Data: "件名", Charset: "UTF-8" },
          Body: { Text: { Data: "本文", Charset: "UTF-8" } },
        },
      },
    });
  });

  it("sends to the local mail receiver when an endpoint URL is configured", async () => {
    const calls = stubFetch(new Response("{}", { status: 200 }));
    await new SesMailAdapter({
      ...config,
      endpointUrl: "http://localhost:8025",
    }).send(message);
    expect(calls[0].url).toBe("http://localhost:8025/v2/email/outbound-emails");
  });

  it("throws with the HTTP status and without the secret when SES answers an error", async () => {
    stubFetch(new Response("denied", { status: 403 }));
    const failure = new SesMailAdapter(config).send(message);
    await expect(failure).rejects.toThrow("SES SendEmail failed with HTTP 403");
    await expect(failure).rejects.not.toThrow(secretAccessKey);
  });

  it.each([
    {
      name: "SES_REGION",
      env: {
        SES_ACCESS_KEY_ID: "a",
        SES_SECRET_ACCESS_KEY: "b",
        MAIL_FROM_ADDRESS: "c",
      },
    },
    {
      name: "SES_ACCESS_KEY_ID",
      env: {
        SES_REGION: "r",
        SES_SECRET_ACCESS_KEY: "b",
        MAIL_FROM_ADDRESS: "c",
      },
    },
    {
      name: "SES_SECRET_ACCESS_KEY",
      env: { SES_REGION: "r", SES_ACCESS_KEY_ID: "a", MAIL_FROM_ADDRESS: "c" },
    },
    {
      name: "MAIL_FROM_ADDRESS",
      env: {
        SES_REGION: "r",
        SES_ACCESS_KEY_ID: "a",
        SES_SECRET_ACCESS_KEY: "b",
        SES_ENDPOINT_URL: " ",
      },
    },
  ])("rejects a missing $name", ({ name, env }) => {
    expect(() => sesMailConfigFromEnv(env)).toThrow(`${name} is missing`);
  });

  it("reads the optional endpoint URL from the environment", () => {
    expect(
      sesMailConfigFromEnv({
        SES_REGION: "us-east-1",
        SES_ACCESS_KEY_ID: "a",
        SES_SECRET_ACCESS_KEY: "b",
        MAIL_FROM_ADDRESS: "c@example.test",
        SES_ENDPOINT_URL: "http://localhost:8025",
      }),
    ).toEqual({
      region: "us-east-1",
      accessKeyId: "a",
      secretAccessKey: "b",
      fromAddress: "c@example.test",
      endpointUrl: "http://localhost:8025",
    });
  });
});
