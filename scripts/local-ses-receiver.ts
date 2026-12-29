import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const startLocalSesReceiver = (input: {
  host: string;
  port: number;
  mailDir: string;
}): Promise<Server> => {
  mkdirSync(input.mailDir, { recursive: true });
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const receivedAt = new Date().toISOString();
      const body = Buffer.concat(chunks).toString("utf8");
      const fileName = `${receivedAt.replaceAll(":", "-")}-${process.hrtime.bigint()}.json`;
      writeFileSync(
        join(input.mailDir, fileName),
        JSON.stringify(
          { receivedAt, method: request.method, path: request.url, body },
          null,
          2,
        ),
      );
      console.log(
        `${receivedAt} ${request.method} ${request.url} ${body.length} bytes saved as ${fileName}`,
      );
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ MessageId: "local-stand-in" }));
    });
  });
  return new Promise((resolve) => {
    server.listen(input.port, input.host, () => resolve(server));
  });
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const mailDir = process.env.LOCAL_MAIL_DIR;
  if (mailDir === undefined || mailDir.trim() === "")
    throw new Error("LOCAL_MAIL_DIR is required");
  await startLocalSesReceiver({
    host: "127.0.0.1",
    port: Number(process.env.LOCAL_SES_RECEIVER_PORT ?? "8025"),
    mailDir,
  });
  console.log(
    `local SES receiver listening on 127.0.0.1, saving mail to ${mailDir}`,
  );
}
