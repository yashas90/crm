export type LeadsListPhase = "loading" | "error" | "empty" | "ready";

/**
 * A leads query with no page is not "empty".
 * Pending covers a disabled query as well as the first fetch, so a deadline
 * has to turn that wait into an error instead of leaving the skeleton up.
 */
export function leadsListPhase(input: {
  hasData: boolean;
  isError: boolean;
  isFetching: boolean;
  isPending: boolean;
  stalled: boolean;
}): LeadsListPhase {
  if (input.hasData) return "ready";
  if (input.isError || input.stalled) return "error";
  if (input.isPending || input.isFetching) return "loading";
  return "empty";
}
