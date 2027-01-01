import { describe, expect, it } from "vitest";
import {
  type ApiResultAction,
  type ApiResultState,
  apiResultReducer,
  initialApiResultState,
} from "./apiResult";

type Items = { items: string[] };

const path = "/api/documents?q=";
const otherPath = "/api/documents?q=other";
const empty: Items = { items: [] };
const listed: Items = { items: ["registered"] };
const newer: Items = { items: ["registered", "extracted"] };

const requested = (
  requestPath: string,
  sequence: number,
): ApiResultAction<Items> => ({
  type: "requested",
  path: requestPath,
  sequence,
});
const succeeded = (
  requestPath: string,
  sequence: number,
  data: Items,
): ApiResultAction<Items> => ({
  type: "succeeded",
  path: requestPath,
  sequence,
  data,
});
const failed = (
  requestPath: string,
  sequence: number,
  message: string,
): ApiResultAction<Items> => ({
  type: "failed",
  path: requestPath,
  sequence,
  message,
});

const cases: {
  name: string;
  actions: ApiResultAction<Items>[];
  expected: { data: Items; loading: boolean; error: string | null };
}[] = [
  {
    name: "first load shows loading until its response arrives",
    actions: [requested(path, 1)],
    expected: { data: empty, loading: true, error: null },
  },
  {
    name: "response of the only request is shown",
    actions: [requested(path, 1), succeeded(path, 1, listed)],
    expected: { data: listed, loading: false, error: null },
  },
  {
    name: "reload keeps the last list visible instead of loading",
    actions: [
      requested(path, 1),
      succeeded(path, 1, listed),
      requested(path, 2),
    ],
    expected: { data: listed, loading: false, error: null },
  },
  {
    name: "earlier response that arrives while a reload is pending is shown",
    actions: [
      requested(path, 1),
      requested(path, 2),
      succeeded(path, 1, listed),
    ],
    expected: { data: listed, loading: false, error: null },
  },
  {
    name: "earlier response arriving after a newer one does not overwrite it",
    actions: [
      requested(path, 1),
      requested(path, 2),
      succeeded(path, 2, newer),
      succeeded(path, 1, listed),
    ],
    expected: { data: newer, loading: false, error: null },
  },
  {
    name: "failed reload keeps the last list and shows the message",
    actions: [
      requested(path, 1),
      succeeded(path, 1, listed),
      requested(path, 2),
      failed(path, 2, "読み込みに失敗しました"),
    ],
    expected: {
      data: listed,
      loading: false,
      error: "読み込みに失敗しました",
    },
  },
  {
    name: "earlier failure after a newer list does not replace it",
    actions: [
      requested(path, 1),
      requested(path, 2),
      succeeded(path, 2, newer),
      failed(path, 1, "読み込みに失敗しました"),
    ],
    expected: { data: newer, loading: false, error: null },
  },
  {
    name: "response for a previous path is ignored while loading",
    actions: [
      requested(path, 1),
      requested(otherPath, 2),
      succeeded(path, 1, listed),
    ],
    expected: { data: empty, loading: true, error: null },
  },
  {
    name: "a later success clears the previous error",
    actions: [
      requested(path, 1),
      failed(path, 1, "読み込みに失敗しました"),
      requested(path, 2),
      succeeded(path, 2, listed),
    ],
    expected: { data: listed, loading: false, error: null },
  },
  {
    name: "abandoned request stops loading without data",
    actions: [requested(path, 1), { type: "abandoned", path, sequence: 1 }],
    expected: { data: empty, loading: false, error: null },
  },
  {
    name: "reset to no path stops loading",
    actions: [requested(path, 1), { type: "reset", data: empty }],
    expected: { data: empty, loading: false, error: null },
  },
];

describe("apiResultReducer reload sequences", () => {
  it("keeps the data, loading and error of every reload sequence", () => {
    for (const testCase of cases) {
      const state = testCase.actions.reduce<ApiResultState<Items>>(
        apiResultReducer,
        initialApiResultState<Items>(empty, true),
      );
      expect({
        name: testCase.name,
        data: state.data,
        loading: state.loading,
        error: state.error,
      }).toEqual({ name: testCase.name, ...testCase.expected });
    }
  });
});
