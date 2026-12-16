export type CallingRenderState =
  | "INITIAL_LOADING"
  | "READY"
  | "REFRESHING"
  | "EMPTY"
  | "OFFLINE_WITH_DATA"
  | "RECOVERABLE_ERROR"
  | "PERMISSION_REQUIRED";

export type CallingActivity = "CALL_IN_PROGRESS" | "OUTCOME_EDITING" | "OUTCOME_PENDING_SYNC";

/**
 * What the Data Centre screen is allowed to paint.
 * Call and outcome activity sit beside this state and must not replace it.
 */
export function callingRenderState(input: {
  fetchStatus: "pending" | "error" | "success";
  hasData: boolean;
  rowCount: number;
  isFetching: boolean;
  isOnline: boolean;
  cancelled: boolean;
  httpStatus?: number;
}): CallingRenderState {
  if (input.httpStatus === 401 || input.httpStatus === 403) return "PERMISSION_REQUIRED";
  if (!input.hasData && (input.fetchStatus === "pending" || input.isFetching)) {
    return "INITIAL_LOADING";
  }
  if (input.cancelled && !input.hasData) return "INITIAL_LOADING";
  if (input.fetchStatus === "error" && !input.hasData) return "RECOVERABLE_ERROR";
  if (!input.isOnline && input.hasData) return "OFFLINE_WITH_DATA";
  if (input.hasData && input.rowCount === 0 && !input.isFetching) return "EMPTY";
  if (input.isFetching && input.hasData) return "REFRESHING";
  return "READY";
}

export function showsCallingList(state: CallingRenderState): boolean {
  return state === "READY" || state === "REFRESHING" || state === "OFFLINE_WITH_DATA";
}
