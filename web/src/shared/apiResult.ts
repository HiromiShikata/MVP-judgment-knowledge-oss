export type ApiResultState<T> = {
  data: T;
  loading: boolean;
  error: string | null;
  requestPath: string | null;
  loadedPath: string | null;
  appliedSequence: number;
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
  loadedPath: null,
  appliedSequence: 0,
});

const isApplicable = <T>(
  state: ApiResultState<T>,
  action: { path: string; sequence: number },
) =>
  action.path === state.requestPath && action.sequence > state.appliedSequence;

export function apiResultReducer<T>(
  state: ApiResultState<T>,
  action: ApiResultAction<T>,
): ApiResultState<T> {
  switch (action.type) {
    case "requested":
      return {
        ...state,
        requestPath: action.path,
        loading: state.loadedPath !== action.path,
      };
    case "succeeded":
      if (!isApplicable(state, action)) return state;
      return {
        ...state,
        data: action.data,
        error: null,
        loading: false,
        loadedPath: action.path,
        appliedSequence: action.sequence,
      };
    case "failed":
      if (!isApplicable(state, action)) return state;
      return {
        ...state,
        error: action.message,
        loading: false,
        appliedSequence: action.sequence,
      };
    case "abandoned":
      if (!isApplicable(state, action)) return state;
      return { ...state, loading: false, appliedSequence: action.sequence };
    case "reset":
      return {
        ...state,
        data: action.data,
        error: null,
        loading: false,
        requestPath: null,
        loadedPath: null,
      };
  }
}
