/**
 * The calling queue must stay put while an agent is dialing.
 * Focus, reconnect, and a blanket cache invalidation (NetInfo flickers when
 * the phone app opens) used to replace this list and Android snapped it to the top.
 */

export const CALLING_QUEUE_QUERY = {
  retry: false as const,
  refetchInterval: false as const,
  refetchOnWindowFocus: false as const,
  refetchOnReconnect: false as const,
  meta: { suppressErrorToast: true },
};

/**
 * Operational calling rows must refetch after a confirmed save.
 * `staleTime: "static"` makes this React Query version skip invalidateQueries,
 * so a saved outcome could stay on screen until a manual refresh.
 * The dialer still cannot reorder the list: resolveDisplayedCallingRows freezes
 * it only while the phone app is in front.
 */
export const CALLING_LIST_QUERY = {
  ...CALLING_QUEUE_QUERY,
  refetchOnMount: true as const,
  staleTime: 15_000,
};

type RowIdentity = { recordId: string };

/**
 * Apply a newer payload without reordering rows the agent is already looking at.
 * New ids are appended. Missing ids drop out in place.
 */
export function mergeCallingRows<T extends RowIdentity>(
  previous: readonly T[],
  incoming: readonly T[],
): readonly T[] {
  if (incoming === previous) return previous;
  if (previous.length === 0) return incoming;

  const incomingById = new Map(incoming.map((row) => [row.recordId, row]));
  let changed = false;
  const merged: T[] = [];
  for (const row of previous) {
    const next = incomingById.get(row.recordId);
    if (!next) {
      changed = true;
      continue;
    }
    incomingById.delete(row.recordId);
    if (next !== row) changed = true;
    merged.push(next);
  }
  for (const row of incoming) {
    if (!incomingById.has(row.recordId)) continue;
    merged.push(row);
    changed = true;
  }
  if (!changed) return previous;
  return merged;
}

/** While the dialer is in front, keep the exact array the list already has. */
export function resolveDisplayedCallingRows<T extends RowIdentity>(
  previous: readonly T[],
  incoming: readonly T[],
  callInProgress: boolean,
): readonly T[] {
  if (callInProgress && previous.length > 0) return previous;
  return mergeCallingRows(previous, incoming);
}

/**
 * Session order stays put. A background payload may patch a row, but it may
 * not drop or reorder rows that are still on the calling list. A card the
 * server already removed leaves as soon as that payload omits it.
 */
export function holdSessionCallingRows<T extends RowIdentity & { actionable?: boolean }>(
  previous: readonly T[],
  incoming: readonly T[],
  callInProgress: boolean,
): readonly T[] {
  if (incoming === previous) return previous;
  if (previous.length === 0) {
    const kept = incoming.filter((row) => !removedByConfirmedSave(row.recordId));
    return kept.length === incoming.length ? incoming : kept;
  }
  if (callInProgress) return previous;

  const incomingById = new Map(incoming.map((row) => [row.recordId, row]));
  let changed = false;
  const merged: T[] = [];
  for (const row of previous) {
    const next = incomingById.get(row.recordId);
    if (next) incomingById.delete(row.recordId);
    if (removedByConfirmedSave(row.recordId) || (row.actionable === false && !next)) {
      changed = true;
      continue;
    }
    if (!next) {
      merged.push(row);
      continue;
    }
    if (next !== row) changed = true;
    merged.push(next);
  }
  for (const row of incoming) {
    if (!incomingById.has(row.recordId)) continue;
    incomingById.delete(row.recordId);
    if (removedByConfirmedSave(row.recordId)) {
      changed = true;
      continue;
    }
    merged.push(row);
    changed = true;
  }
  return changed ? merged : previous;
}

function removedByConfirmedSave(recordId: string): boolean {
  return confirmedCallingOutcomes.get(recordId)?.removed === true;
}

/** Pull-to-refresh or leaving the screen. Completed cards leave; survivors keep order. */
export function releaseSessionCallingRows<T extends RowIdentity & { actionable?: boolean }>(
  previous: readonly T[],
  incoming: readonly T[],
): readonly T[] {
  return mergeCallingRows(
    previous.filter((row) => row.actionable !== false),
    incoming,
  );
}

export function markSessionCallingOutcome<
  T extends { recordId: string; status: string; callAttempts: number; actionable?: boolean },
>(
  rows: readonly T[],
  recordId: string,
  result: { removed?: boolean; callingStatus?: string; callAttempts?: number },
): readonly T[] {
  let changed = false;
  const next: T[] = [];
  for (const row of rows) {
    if (row.recordId !== recordId) {
      next.push(row);
      continue;
    }
    if (result.removed === true) {
      changed = true;
      continue;
    }
    const status = result.callingStatus ?? row.status;
    const callAttempts = result.callAttempts ?? row.callAttempts;
    if (status === row.status && callAttempts === row.callAttempts) {
      next.push(row);
      continue;
    }
    changed = true;
    next.push({ ...row, status, callAttempts });
  }
  return changed ? next : rows;
}

/**
 * The list must not call scrollToOffset, scrollToIndex, or maintainVisibleContentPosition.
 * Those calls move the employee after a refresh. The list keeps its own offset.
 */
export function callingListRestoreOffset(
  _callInProgress: boolean,
  _offset: number | null,
): number | null {
  return null;
}

type ConfirmedCallingOutcome = {
  seq: number;
  removed: boolean;
  callingStatus?: string;
  callAttempts?: number;
};

let callingConfirmSeq = 0;
const confirmedCallingOutcomes = new Map<string, ConfirmedCallingOutcome>();

/** A list read records the confirm counter at start so an older payload cannot win. */
export function beginCallingListRead(): { seqAtStart: number } {
  return { seqAtStart: callingConfirmSeq };
}

export function confirmCallingOutcome(
  recordId: string,
  result: { removed?: boolean; callingStatus?: string; callAttempts?: number },
): number {
  callingConfirmSeq += 1;
  confirmedCallingOutcomes.set(recordId, {
    seq: callingConfirmSeq,
    removed: result.removed === true,
    callingStatus: result.callingStatus,
    callAttempts: result.callAttempts,
  });
  return callingConfirmSeq;
}

/**
 * Drop or patch rows a newer confirmed save already decided.
 * A read that started after that save returns the server payload unchanged.
 */
export function applyConfirmedCallingRows<
  T extends { recordId: string; status: string; callAttempts: number },
>(rows: readonly T[], seqAtStart: number): T[] {
  const next: T[] = [];
  for (const row of rows) {
    const stamp = confirmedCallingOutcomes.get(row.recordId);
    if (!stamp || stamp.seq <= seqAtStart) {
      next.push(row);
      continue;
    }
    if (stamp.removed) continue;
    const status = stamp.callingStatus ?? row.status;
    const callAttempts = stamp.callAttempts ?? row.callAttempts;
    if (status === row.status && callAttempts === row.callAttempts) {
      next.push(row);
      continue;
    }
    next.push({ ...row, status, callAttempts });
  }
  return next;
}

export function resetCallingOutcomeAuthorityForTests() {
  callingConfirmSeq = 0;
  confirmedCallingOutcomes.clear();
}

/** Queue payload. Stats may refresh the tab badge; they must not replace this list. */
export function isCallingListQueryKey(queryKey: readonly unknown[]): boolean {
  const head = queryKey[0];
  return head === "calling-data" || head === "calling-daily-status";
}

export function applyOutcomeToCallingRows<
  T extends { recordId: string; status: string; callAttempts: number },
>(
  rows: readonly T[] | undefined,
  recordId: string,
  result: { removed?: boolean; callingStatus?: string; callAttempts?: number },
): readonly T[] | undefined {
  if (!rows) return rows;
  if (result.removed) return rows.filter((row) => row.recordId !== recordId);
  if (result.callingStatus == null && result.callAttempts == null) return rows;
  let changed = false;
  const next = rows.map((row) => {
    if (row.recordId !== recordId) return row;
    const status = result.callingStatus ?? row.status;
    const callAttempts = result.callAttempts ?? row.callAttempts;
    if (status === row.status && callAttempts === row.callAttempts) return row;
    changed = true;
    return { ...row, status, callAttempts };
  });
  return changed ? next : rows;
}
