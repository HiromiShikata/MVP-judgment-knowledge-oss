import type { AppDependencies } from "../adapter-interface/ports.js";

export type ErrorNotificationInput = {
  error: unknown;
  routePattern: string;
};

const errorName = (error: unknown) =>
  error instanceof Error ? error.name : "UnknownError";

const topFrame = (error: unknown) => {
  const stack = error instanceof Error && error.stack ? error.stack : "";
  const frame = stack
    .split("\n")
    .slice(1)
    .find((line) => line.trim().startsWith("at "));
  return (frame ?? "").trim().replace(/:\d+/g, "");
};

const sha256Hex = async (text: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};

export const errorNotificationNotify = async (
  dependencies: AppDependencies,
  input: ErrorNotificationInput,
): Promise<void> => {
  const to = dependencies.paidSaas.errorNotificationTo;
  if (!dependencies.paidSaas.enabled || to === null) return;
  try {
    const mail = dependencies.mail;
    if (mail === null) throw new Error("Mail port is not configured");
    const name = errorName(input.error);
    const frame = topFrame(input.error);
    const now = dependencies.clock.now();
    const day = now.toISOString().slice(0, 10);
    const fingerprint = await sha256Hex(
      `${name}\n${input.routePattern}\n${frame}`,
    );
    const notification =
      await dependencies.errorNotificationRepository.incrementErrorNotificationCount(
        {
          fingerprint,
          day,
          occurredAt: now,
          summary: `${name} ${input.routePattern}`,
        },
      );
    if (notification.notifiedAt !== null) return;
    const claimed =
      await dependencies.errorNotificationRepository.claimErrorNotificationMail(
        { fingerprint, day, notifiedAt: now },
      );
    if (!claimed) return;
    await mail.send({
      to,
      subject: `[エラー通知] ${name} ${input.routePattern}`,
      text: [
        `発生日（UTC）: ${day}`,
        `初回の発生時刻: ${notification.firstOccurredAt.toISOString()}`,
        `件数（この日）: ${notification.count}`,
        `エラーの種類: ${name}`,
        `経路: ${input.routePattern}`,
        `発生箇所: ${frame}`,
        `識別子: ${fingerprint}`,
      ].join("\n"),
    });
  } catch (notifyError) {
    console.error("Error notification failed", notifyError);
  }
};
