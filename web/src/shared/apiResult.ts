export type ApiResultState<T> = {
  data: T;
  loading: boolean;
  error: string | null;
  requestPath: string | null;
  latestSequence: number;
};

export type ApiResultAction<T> =
  | { type: "requested"; path: string; sequence: number }
  | { type: "succeeded"; path: string; sequence: number; data: T }
  | { type: "failed"; path: string; sequence: number; message: string }
  | { type: "abandoned"; path: string; sequence: number }
  | { type: "reset"; data: T };

export const initialApiResultState = <T>(
  data: T,
  loading: boolean,
): ApiResultState<T> => ({
  data,
  loading,
  error: null,
  requestPath: null,
  latestSequence: 0,
});

const isLatest = <T>(
  state: ApiResultState<T>,
  action: { path: string; sequence: number },
) =>
  action.path === state.requestPath && action.sequence === state.latestSequence;

export function apiResultReducer<T>(
  state: ApiResultState<T>,
  action: ApiResultAction<T>,
): ApiResultState<T> {
  switch (action.type) {
    case "requested":
      return {
        ...state,
        loading: true,
        requestPath: action.path,
        latestSequence: action.sequence,
      };
    case "succeeded":
      if (!isLatest(state, action)) return state;
      return { ...state, data: action.data, error: null, loading: false };
    case "failed":
      if (!isLatest(state, action)) return state;
      return { ...state, error: action.message, loading: false };
    case "abandoned":
      if (!isLatest(state, action)) return state;
      return { ...state, loading: false };
    case "reset":
      return {
        ...state,
        data: action.data,
        error: null,
        loading: false,
        requestPath: null,
      };
  }
}
