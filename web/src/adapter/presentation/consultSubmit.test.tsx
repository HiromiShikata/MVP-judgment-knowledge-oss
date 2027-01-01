import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { paymentRequiredReason } from "../repository/apiFailure";
import { submitConsultation as submitConsultationRequest } from "../repository/consultations";
import {
  ConsultSubmitButton,
  consultationFailureMessage,
} from "./consultSubmit";

const submitConsultation = (body: FormData | string) =>
  submitConsultationRequest(body, consultationFailureMessage);

const limit =
  "1日の利用上限に達しました。2026年12月31日 09:00（日本時間）以降に利用できます。";
const generic =
  "相談を送れませんでした。もう一度「相談する」を押してください。";
afterEach(() => vi.unstubAllGlobals());
describe("consultation submission", () => {
  it("maps failure messages", () => {
    const cases: [number, { error?: string }, string][] = [
      [429, { error: limit }, limit],
      [400, { error: "詳細" }, "詳細"],
      [400, {}, "入力内容を確認してください"],
      [500, { error: "" }, generic],
      [500, {}, generic],
      [503, { error: "Service Unavailable" }, generic],
      [402, { error: "Payment required" }, paymentRequiredReason],
    ];
    for (const [status, body, expected] of cases)
      expect(consultationFailureMessage(status, body)).toBe(expected);
  });
  it("saves and maps response and network failures", async () => {
    const cases = [
      {
        response: new Response(JSON.stringify({ id: "abc" }), { status: 201 }),
        expected: { kind: "saved", id: "abc" },
      },
      {
        response: new Response(null, { status: 401 }),
        expected: { kind: "unauthorized" },
      },
      {
        response: new Response(JSON.stringify({ error: limit }), {
          status: 429,
        }),
        expected: { kind: "failed", status: 429, message: limit },
      },
      {
        response: new Response("{}", { status: 400 }),
        expected: {
          kind: "failed",
          status: 400,
          message: "入力内容を確認してください",
        },
      },
      {
        response: new Response(null, { status: 500 }),
        expected: { kind: "failed", status: 500, message: generic },
      },
      {
        response: new Response(JSON.stringify({ error: "Payment required" }), {
          status: 402,
        }),
        expected: {
          kind: "failed",
          status: 402,
          message: paymentRequiredReason,
        },
      },
      {
        response: null,
        expected: { kind: "failed", status: 0, message: generic },
      },
    ];
    for (const { response, expected } of cases) {
      const fetchStub = response
        ? vi.fn().mockResolvedValue(response)
        : vi.fn().mockRejectedValue(new Error("network"));
      vi.stubGlobal("fetch", fetchStub);
      expect(await submitConsultation("{}")).toEqual(expected);
      expect(fetchStub).toHaveBeenCalledWith(
        "/api/consultations",
        expect.objectContaining({ method: "POST", body: "{}" }),
      );
    }
  });
  it("disables the button and shows progress only while pending", () => {
    const pending = renderToStaticMarkup(
      <ConsultSubmitButton pending onClick={() => {}} />,
    );
    expect(pending).toContain("過去の判断を探しています");
    expect(pending).toContain("disabled");
    const ready = renderToStaticMarkup(
      <ConsultSubmitButton pending={false} onClick={() => {}} />,
    );
    expect(ready).toContain("相談する");
    expect(ready).not.toContain("disabled");
  });
});
