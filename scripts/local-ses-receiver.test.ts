import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startLocalSesReceiver } from "./local-ses-receiver.js";

describe("startLocalSesReceiver", () => {
  let server: Server | undefined;
  let mailDir: string | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => {
      if (server === undefined) return resolve();
      server.close(() => resolve());
    });
    if (mailDir !== undefined)
      rmSync(mailDir, { recursive: true, force: true });
    server = undefined;
    mailDir = undefined;
  });

  it.each([
    {
      name: "answers 200 with a message id and saves the request body",
      path: "/v2/email/outbound-emails",
      body: '{"Content":{"Simple":{"Subject":{"Data":"test"}}}}',
      expectedStatus: 200,
    },
    {
      name: "saves a request for any path without reading the path",
      path: "/any/other/path",
      body: "plain text",
      expectedStatus: 200,
    },
  ])("$name", async ({ path, body, expectedStatus }) => {
    mailDir = mkdtempSync(join(tmpdir(), "local-ses-receiver-test-"));
    server = await startLocalSesReceiver({
      host: "127.0.0.1",
      port: 0,
      mailDir,
    });
    const address = server.address();
    if (address === null || typeof address === "string")
      throw new Error("no port");
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method: "POST",
      body,
    });
    expect(response.status).toBe(expectedStatus);
    expect(await response.json()).toEqual({ MessageId: "local-stand-in" });
    const files = readdirSync(mailDir);
    expect(files).toHaveLength(1);
    const saved = JSON.parse(
      readFileSync(join(mailDir, files[0] as string), "utf8"),
    );
    expect(saved).toMatchObject({ method: "POST", path, body });
  });
});
