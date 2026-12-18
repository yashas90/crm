import { ListSkeleton } from "@/components/ui/Skeleton";
import { isCancelledQueryError } from "@/hooks/useStaleQueryBanner";
import { ApiRequestError, apiGet, apiPost } from "@/lib/apiClient";
import { getCurrentUserId } from "@/lib/auth";
import { waitForOutgoingCall } from "@/lib/callLogNative";
import {
  CALLING_LIST_QUERY,
  CALLING_QUEUE_QUERY,
  applyConfirmedCallingRows,
  beginCallingListRead,
  confirmCallingOutcome,
  holdSessionCallingRows,
  markSessionCallingOutcome,
  releaseSessionCallingRows,
} from "@/lib/callingQueueList";
import { callingRenderState, showsCallingList } from "@/lib/callingRenderState";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import {
  cachedHandsetSims,
  listHandsetSims,
  openDataCentreCallSession,
} from "@/lib/dataCentreDial";
import { retainDataCentreScreen } from "@/lib/dataCentreForegroundGuard";
import { persistDataCentreSnapshot, planDataCentreRecovery } from "@/lib/dataCentreRecovery";
import { FLAT_LIST_PERF } from "@/lib/flatList";
import {
  onDataCentreOutcomeSynced,
  queuePendingDataCentreOutcome,
  reconcilePendingDataCentreOutcomes,
} from "@/lib/pendingDataCentreOutcome";
import { queuePendingPersonalSimEvidence } from "@/lib/pendingPersonalSimEvidence";
import { dialPhoneNumber } from "@/lib/phoneActions";
import { queryRetryCount, queryRetryDelay } from "@/lib/queryRetry";
import {
  noteCallingListCause,
  noteCallingListLayout,
  setCallingListEmployeeScroll,
  traceStability,
} from "@/lib/stabilityTrace";
import { useNetwork } from "@/providers/network-provider";
import { useTheme } from "@/providers/theme-provider";
import { colors, radii, spacing, typography } from "@/theme";
import { TAB_BAR_SCROLL_PADDING } from "@/theme/layout";
import DateTimePicker from "@react-native-community/datetimepicker";
import { NavigationContext } from "@react-navigation/native";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  FlatList,
  Keyboard,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type CallingRow = {
  recordId: string;
  name: string;
  phone: string;
  city: string | null;
  budget: string | null;
  propertyType: string | null;
  bedrooms: string | null;
  status: string;
  callAttempts: number;
  assignedAt: string;
  callbackScheduledAt: string | null;
  /** False after a confirmed outcome that would otherwise delete the card. */
  actionable?: boolean;
};

type DailyStatus = {
  contactsRequestedToday: number;
  maxDailyLimit: number;
  remaining: number;
  paused: boolean;
  resetsAt: string;
};

const OUTCOMES = [
  ["interested", "Interested"],
  ["not_interested", "Not Interested"],
  ["callback", "Schedule Callback"],
  ["no_answer", "No Answer"],
  ["busy", "Busy"],
  ["invalid", "Invalid"],
  ["dnc", "DNC"],
] as const;

const DISQUALIFY = [
  ["not_interested", "Not Interested", "not_interested"],
  ["wrong_number", "Wrong Number", "invalid"],
  ["invalid_contact", "Invalid Contact", "invalid"],
  ["already_purchased", "Already Purchased", "not_interested"],
  ["dnc", "Do Not Call", "dnc"],
  ["other", "Other", "not_interested"],
] as const;

const CITIES = ["", "Bangalore", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"];

/** Same array every render so FlatList does not treat "no rows yet" as new data. */
const EMPTY_CALLING_ROWS: CallingRow[] = [];

type CallingStats = {
  remaining: number;
  pending: number;
  retry: number;
  callbacks: number;
  badge?: number;
  available?: number;
  dailyLimit?: number;
  allocatedToday?: number;
  remainingQuota?: number;
  attempted?: number;
  connected?: number;
  notConnected?: number;
  interested?: number;
  convertedLeads?: number;
};

type HeaderModel = {
  remainingLabel: number;
  pending: number;
  retry: number;
  callbacks: number;
  contactsRequestedToday: number;
  maxDailyLimit: number;
  remainingToday: number;
  paused: boolean;
  resetsAt: string | null;
  limitReached: boolean;
  search: string;
  onSearch: (value: string) => void;
  onCity: (value: string) => void;
  propertyType: string | null;
  onPropertyType: (value: string | null) => void;
  onRequest: () => void;
  message: string | null;
  available: number;
  attempted: number;
  connected: number;
  notConnected: number;
  interested: number;
  convertedLeads: number;
  requesting: boolean;
};

const CallingHeaderContext = createContext<HeaderModel | null>(null);

/** Stable type so a stats tick cannot swap the FlatList header element (Android jumps to top). */
function CallingDataListHeader() {
  const model = useContext(CallingHeaderContext);
  if (!model) return <View style={{ minHeight: 8 }} />;
  return <CallingListHeader {...model} />;
}

/** Navigation props are unused; accept object so React Navigation and unit tests both type-check. */
export function CallingDataScreen(_props: object = {}) {
  const { colors, styles } = useScreenTheme();
  const { isOnline } = useNetwork();

  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [qualifyMode, setQualifyMode] = useState<null | "lead" | "disqualify" | "callback">(null);
  const [disqualifyKey, setDisqualifyKey] =
    useState<(typeof DISQUALIFY)[number][0]>("not_interested");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [pressingId, setPressingId] = useState<string | null>(null);
  const [city, setCity] = useState("");
  const [propertyType, setPropertyType] = useState<string | null>(null);
  const [pendingDial, setPendingDial] = useState<CallingRow | null>(null);
  const [active, setActive] = useState<CallingRow | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [callbackAt, setCallbackAt] = useState(new Date(Date.now() + 60 * 60 * 1000));
  const [showPicker, setShowPicker] = useState<"date" | "time" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [simTarget, setSimTarget] = useState<CallingRow | null>(null);
  const [structureEpoch, setStructureEpoch] = useState(0);
  const [simChoices, setSimChoices] = useState<{ subscriptionId: string; label: string }[]>([]);
  const requestKey = useRef<string | null>(null);

  const listRef = useRef<FlatList<CallingRow>>(null);
  const scrollOffsetRef = useRef(0);
  const releaseStructureRef = useRef(false);
  const recoveryAppliedRef = useRef(false);
  const displayedRef = useRef<readonly CallingRow[]>(EMPTY_CALLING_ROWS);
  const searchRef = useRef(search);
  const activeRef = useRef(active);
  const pendingDialRef = useRef(pendingDial);
  const dialerBackgroundRef = useRef(false);
  const dialStartedAtRef = useRef(0);
  const detectedDurationRef = useRef<number | null>(null);
  const detectedCallLogRef = useRef<string | null>(null);
  const evidencePostedRef = useRef<string | null>(null);
  const sessionRef = useRef<string | null>(null);
  const dialingRef = useRef<string | null>(null);
  const outcomeRef = useRef<string | null>(null);
  const notesRef = useRef("");
  const qualifyModeRef = useRef<typeof qualifyMode>(null);
  const disqualifyKeyRef = useRef(disqualifyKey);
  const projectIdRef = useRef<string | null>(null);
  const callbackAtRef = useRef(callbackAt);
  searchRef.current = search;
  outcomeRef.current = outcome;
  notesRef.current = notes;
  qualifyModeRef.current = qualifyMode;
  disqualifyKeyRef.current = disqualifyKey;
  projectIdRef.current = projectId;
  callbackAtRef.current = callbackAt;
  activeRef.current = active;
  pendingDialRef.current = pendingDial;

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchDraft.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  useEffect(() => {
    if (qualifyMode !== "lead") return;
    let cancelled = false;
    void apiGet<{ items?: { id: string; name: string }[] }>("/api/projects?page=1&pageSize=30")
      .then((data) => {
        if (cancelled) return;
        const items = Array.isArray(data?.items) ? data.items : [];
        setProjects(items.filter((item) => item?.id && item?.name));
      })
      .catch(() => {
        if (!cancelled) setProjects([]);
      });
    return () => {
      cancelled = true;
    };
  }, [qualifyMode]);

  const status = useQuery({
    queryKey: ["calling-daily-status"],
    queryFn: () => apiGet<DailyStatus>("/api/agent/daily-status"),
    ...CALLING_LIST_QUERY,
  });
  const stats = useQuery({
    queryKey: ["calling-stats"],
    queryFn: () => apiGet<CallingStats>("/api/agent/calling-data/stats"),
    ...CALLING_QUEUE_QUERY,
  });
  const list = useQuery({
    queryKey: ["calling-data", search],
    queryFn: async ({ signal }) => {
      const ticket = beginCallingListRead();
      try {
        const rows = await apiGet<CallingRow[]>(
          `/api/agent/calling-data${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`,
          { signal },
        );
        noteCallingListCause("query-refresh");
        return applyConfirmedCallingRows(rows ?? [], ticket.seqAtStart);
      } catch (error) {
        if (!isCancelledQueryError(error)) traceStability("calling-list-refresh-failed");
        throw error;
      }
    },
    placeholderData: keepPreviousData,
    ...CALLING_LIST_QUERY,
    retry: queryRetryCount,
    retryDelay: queryRetryDelay,
  });

  const request = useMutation({
    mutationFn: () => {
      requestKey.current ??= `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      return apiPost<{
        status: string;
        contactsAssigned: number;
        denialReason: string | null;
        message?: string;
        alreadyLeads: { message: string }[];
      }>("/api/agent/request-data", {
        city: city || null,
        propertyType,
        idempotencyKey: requestKey.current,
      });
    },
    onSuccess: async (data) => {
      requestKey.current = null;
      setMessage(
        data.message ?? data.denialReason ?? `Assigned ${data.contactsAssigned} contacts.`,
      );
      await Promise.all([list.refetch(), stats.refetch(), status.refetch()]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : "Request failed"),
  });

  const publishCallingOutcome = useCallback(
    (
      recordId: string,
      result: { removed?: boolean; callingStatus?: string; callAttempts?: number },
      previousStatus?: string,
    ) => {
      const queueKey = ["calling-data", searchRef.current] as const;
      const visible = markSessionCallingOutcome(displayedRef.current, recordId, result);
      displayedRef.current = visible;
      queryClient.setQueryData<CallingRow[]>(queueKey, visible.slice());
      if (!previousStatus) return;
      queryClient.setQueryData<CallingStats>(["calling-stats"], (current) =>
        shiftCallingStats(current, previousStatus, result),
      );
    },
    [queryClient],
  );

  const save = useMutation({
    mutationFn: async () => {
      const row = activeRef.current;
      const chosen = outcomeRef.current;
      if (row && chosen) {
        traceStability("outcome-submit", { outcome: chosen, recordId: row.recordId });
      }
      const noteDraft = notesRef.current;
      const mode = qualifyModeRef.current;
      const reasonKey = disqualifyKeyRef.current;
      const selectedProject = projectIdRef.current;
      const when = callbackAtRef.current;
      if (!row || !chosen) throw new Error("Choose an outcome");
      const sessionId = sessionRef.current;
      const callLogId = detectedCallLogRef.current;
      if (sessionId && callLogId && evidencePostedRef.current !== callLogId) {
        evidencePostedRef.current = callLogId;
        const evidence = {
          sessionId,
          callLogId,
          durationSeconds: detectedDurationRef.current ?? 0,
          deviceObservedAt: new Date().toISOString(),
          normalizedCallStart: new Date(dialStartedAtRef.current || Date.now()).toISOString(),
          technicalFailure: false,
          direction: "outgoing" as const,
        };
        try {
          await apiPost("/api/calls/personal-sim/evidence", evidence);
        } catch (error) {
          if (error instanceof ApiRequestError && error.code === "NETWORK_ERROR") {
            await queuePendingPersonalSimEvidence(evidence);
          }
          // Evidence is talk-time only. A rejected or offline upload must not
          // block the customer status the employee just chose.
        }
      }
      const reason = DISQUALIFY.find((item) => item[0] === reasonKey);
      const noteText = noteDraft.trim() || (mode === "disqualify" ? (reason?.[1] ?? "") : "");
      return apiPost<{
        message: string;
        leadCode: string | null;
        removed?: boolean;
        callingStatus?: string;
        callAttempts?: number;
      }>("/api/agent/log-outcome", {
        record_id: row.recordId,
        outcome: chosen,
        notes: noteText || null,
        callback_time: chosen === "callback" ? when.toISOString() : null,
        follow_up_at: chosen === "interested" ? when.toISOString() : null,
        durationSeconds: detectedDurationRef.current ?? undefined,
        project_id: chosen === "interested" ? selectedProject : null,
      });
    },
    onSuccess: (data) => {
      const row = activeRef.current;
      if (row) {
        confirmCallingOutcome(row.recordId, data);
        publishCallingOutcome(row.recordId, data, row.status);
      }
      traceStability("outcome-confirm", {
        outcome: outcomeRef.current,
        recordId: row?.recordId ?? null,
      });
      // Stats come from the confirmed save. Do not refetch the calling list:
      // replacing it moves the employee. The list offset stays where it is,
      // so the next customer moves up once and the list does not jump back.
      void queryClient.refetchQueries({ queryKey: ["calling-stats"] });
      void queryClient.refetchQueries({ queryKey: ["calling-daily-status"] });
      detectedDurationRef.current = null;
      detectedCallLogRef.current = null;
      sessionRef.current = null;
      setPendingDial(null);
      setQualifyMode(null);
      setProjectId(null);
      setPressingId(null);
      setMessage(data.leadCode ? `Lead ${data.leadCode} created` : data.message);
      setActive(null);
      setOutcome(null);
      setNotes("");
      if (data.leadCode) {
        void queryClient.invalidateQueries({ queryKey: ["leads"] });
        void queryClient.invalidateQueries({ queryKey: ["my-leads"] });
        void queryClient.invalidateQueries({ queryKey: ["my-leads-stats"] });
      }
    },
    onError: (error) => {
      const row = activeRef.current;
      const chosen = outcomeRef.current;
      traceStability("outcome-failed");
      if (row && chosen && error instanceof ApiRequestError && error.code === "NETWORK_ERROR") {
        const reason = DISQUALIFY.find((item) => item[0] === disqualifyKeyRef.current);
        const noteText =
          notesRef.current.trim() ||
          (qualifyModeRef.current === "disqualify" ? (reason?.[1] ?? "") : "");
        void queuePendingDataCentreOutcome({
          recordId: row.recordId,
          outcome: chosen,
          notes: noteText || null,
          callbackTime: chosen === "callback" ? callbackAtRef.current.toISOString() : null,
          followUpAt: chosen === "interested" ? callbackAtRef.current.toISOString() : null,
          durationSeconds: detectedDurationRef.current ?? undefined,
          projectId: chosen === "interested" ? projectIdRef.current : null,
          attemptsBefore: row.callAttempts,
        });
        setMessage("Pending Sync. This is not confirmed until the server accepts it.");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Could not save");
    },
  });

  useEffect(() => {
    return onDataCentreOutcomeSynced((synced) => {
      const row = activeRef.current;
      publishCallingOutcome(
        synced.recordId,
        synced,
        row?.recordId === synced.recordId ? row.status : undefined,
      );
      if (row?.recordId !== synced.recordId) return;
      setPendingDial(null);
      setQualifyMode(null);
      setProjectId(null);
      setPressingId(null);
      setMessage(synced.leadCode ? `Lead ${synced.leadCode} created` : synced.message);
      setActive(null);
      setOutcome(null);
      setNotes("");
    });
  }, [publishCallingOutcome]);

  const persistSnapshot = useCallback(() => {
    const userId = getCurrentUserId();
    if (!userId) return;
    const row = activeRef.current ?? pendingDialRef.current;
    const phase =
      pendingDialRef.current && !activeRef.current
        ? "dialling"
        : activeRef.current
          ? "outcome-open"
          : "idle";
    void persistDataCentreSnapshot({
      userId,
      screen: "CallingTab",
      phase,
      sessionId: sessionRef.current,
      recordId: row?.recordId ?? null,
      outcome: outcomeRef.current,
      attemptsBefore: row?.callAttempts ?? null,
      notes: notesRef.current || null,
      callbackAt: callbackAtRef.current.toISOString(),
      scrollOffset: scrollOffsetRef.current,
      savedAt: Date.now(),
    });
  }, []);

  useEffect(() => {
    if (!list.data) return;
    void reconcilePendingDataCentreOutcomes(list.data);
    if (recoveryAppliedRef.current) return;
    recoveryAppliedRef.current = true;
    const userId = getCurrentUserId();
    const plan = planDataCentreRecovery(userId, list.data);
    if (plan.kind === "drop-customer") {
      traceStability("restore-customer-dropped");
      persistSnapshot();
      return;
    }
    if (plan.kind !== "restore") return;
    const row = list.data.find((item) => item.recordId === plan.recordId);
    if (!row) return;
    if (plan.sessionId) {
      sessionRef.current = plan.sessionId;
      traceStability("session-restored", { sessionId: plan.sessionId, recordId: plan.recordId });
    }
    if (plan.phase === "dialling") {
      setPendingDial(row);
      return;
    }
    setActive(row);
    if (plan.outcome) {
      outcomeRef.current = plan.outcome;
      setOutcome(plan.outcome);
    }
    if (plan.notes) {
      notesRef.current = plan.notes;
      setNotes(plan.notes);
    }
    if (plan.callbackAt) {
      const when = new Date(plan.callbackAt);
      if (!Number.isNaN(when.getTime())) setCallbackAt(when);
    }
  }, [list.data, persistSnapshot]);

  useEffect(() => {
    if (!pendingDial && !active) return;
    persistSnapshot();
    return retainDataCentreScreen();
  }, [pendingDial, active, persistSnapshot]);

  const dialing = pendingDial != null && active == null;
  const incoming = list.data ?? EMPTY_CALLING_ROWS;
  const seenSearchRef = useRef(search);
  if (seenSearchRef.current !== search && !dialing) {
    seenSearchRef.current = search;
    displayedRef.current = EMPTY_CALLING_ROWS;
  }
  const rows =
    dialing && displayedRef.current.length > 0
      ? displayedRef.current
      : releaseStructureRef.current
        ? releaseSessionCallingRows(displayedRef.current, incoming)
        : holdSessionCallingRows(displayedRef.current, incoming, false);
  if (releaseStructureRef.current && !dialing) releaseStructureRef.current = false;
  displayedRef.current = rows;
  void structureEpoch;
  const httpStatus = list.error instanceof ApiRequestError ? list.error.status : undefined;
  const renderState = callingRenderState({
    fetchStatus: list.status,
    hasData: list.data !== undefined,
    rowCount: list.data?.length ?? 0,
    isFetching: list.isFetching,
    isOnline,
    cancelled: isCancelledQueryError(list.error),
    httpStatus,
  });

  const remainingToday = status.data?.remaining ?? 0;
  const limitReached = remainingToday <= 0 || Boolean(status.data?.paused);
  const headerCounts = useMemo(
    () => ({
      pending: stats.data?.pending ?? rows.filter((row) => row.status === "pending").length,
      retry: stats.data?.retry ?? rows.filter((row) => row.status === "retry").length,
      callbacks: stats.data?.callbacks ?? rows.filter((row) => row.status === "callback").length,
    }),
    [rows, stats.data],
  );

  const onRequest = useCallback(() => {
    request.mutate();
  }, [request.mutate]);

  const liveHeader = useMemo<HeaderModel>(
    () => ({
      remainingLabel: stats.data?.remaining ?? rows.length,
      pending: headerCounts.pending,
      retry: headerCounts.retry,
      callbacks: headerCounts.callbacks,
      contactsRequestedToday: status.data?.contactsRequestedToday ?? 0,
      maxDailyLimit: status.data?.maxDailyLimit ?? stats.data?.dailyLimit ?? 100,
      available: stats.data?.available ?? 0,
      attempted: stats.data?.attempted ?? 0,
      connected: stats.data?.connected ?? 0,
      notConnected: stats.data?.notConnected ?? 0,
      interested: stats.data?.interested ?? 0,
      convertedLeads: stats.data?.convertedLeads ?? 0,
      requesting: request.isPending,
      remainingToday,
      paused: Boolean(status.data?.paused),
      resetsAt: status.data?.resetsAt ?? null,
      limitReached,
      search: searchDraft,
      onSearch: setSearchDraft,
      message:
        list.isError && rows.length > 0 && !isCancelledQueryError(list.error)
          ? "Calling list could not refresh. Showing the last confirmed contacts."
          : message,
      onCity: setCity,
      propertyType,
      onPropertyType: setPropertyType,
      onRequest,
    }),
    [
      headerCounts,
      limitReached,
      list.error,
      list.isError,
      message,
      onRequest,
      propertyType,
      remainingToday,
      request.isPending,
      rows.length,
      searchDraft,
      stats.data?.attempted,
      stats.data?.available,
      stats.data?.connected,
      stats.data?.convertedLeads,
      stats.data?.dailyLimit,
      stats.data?.interested,
      stats.data?.notConnected,
      stats.data?.remaining,
      status.data?.contactsRequestedToday,
      status.data?.maxDailyLimit,
      status.data?.paused,
      status.data?.resetsAt,
    ],
  );
  const frozenHeaderRef = useRef(liveHeader);
  if (!dialing) frozenHeaderRef.current = liveHeader;
  const headerModel = dialing ? frozenHeaderRef.current : liveHeader;

  const openOutcomeFor = useCallback((item: CallingRow) => {
    setPendingDial(null);
    dialingRef.current = null;
    setPressingId(null);
    dialerBackgroundRef.current = false;
    setQualifyMode(null);
    setActive(item);
    setOutcome(null);
    setNotes("");
  }, []);

  const openQualify = useCallback((item: CallingRow, mode: "lead" | "disqualify" | "callback") => {
    setPendingDial(null);
    setPressingId(null);
    setActive(item);
    setNotes("");
    setProjectId(null);
    setQualifyMode(mode);
    qualifyModeRef.current = mode;
    if (mode === "lead") {
      outcomeRef.current = "interested";
      setOutcome("interested");
    } else if (mode === "callback") {
      outcomeRef.current = "callback";
      setOutcome("callback");
    } else {
      disqualifyKeyRef.current = "not_interested";
      outcomeRef.current = "not_interested";
      setDisqualifyKey("not_interested");
      setOutcome("not_interested");
    }
  }, []);

  const placeAuthorizedCall = useCallback(
    async (item: CallingRow, simSubscriptionId: string | null) => {
      setSimTarget(null);
      dialStartedAtRef.current = Date.now();
      dialerBackgroundRef.current = false;
      if (activeRef.current?.recordId !== item.recordId) {
        setPendingDial(item);
        setActive(null);
        setOutcome(null);
        setNotes("");
        setQualifyMode(null);
      }
      const sessionId = await openDataCentreCallSession({
        recordId: item.recordId,
        destination: item.phone,
        simSubscriptionId,
      });
      if (!sessionId) {
        dialingRef.current = null;
        setPressingId(null);
        if (pendingDialRef.current?.recordId === item.recordId) setPendingDial(null);
        sessionRef.current = null;
        setMessage("This call was not authorized, so the dialer was not opened.");
        return;
      }
      sessionRef.current = sessionId;
      traceStability("session-created", { sessionId, recordId: item.recordId });
      persistSnapshot();
      if (activeRef.current?.recordId === item.recordId) {
        dialingRef.current = null;
        setPressingId(null);
        return;
      }
      const opened = await dialPhoneNumber(item.phone);
      if (opened) traceStability("dialler-open", { sessionId, recordId: item.recordId });
      dialingRef.current = null;
      setPressingId(null);
      if (!opened) {
        setPendingDial(null);
        sessionRef.current = null;
      } else {
        persistSnapshot();
      }
    },
    [persistSnapshot],
  );

  const onCallRow = useCallback(
    (item: CallingRow) => {
      if (item.actionable === false || dialingRef.current) return;
      dialingRef.current = item.recordId;
      evidencePostedRef.current = null;
      Keyboard.dismiss();
      setPressingId(item.recordId);
      setPendingDial(item);
      setMessage(null);
      // Freeze the list while dialing, but do NOT mount the outcome Modal yet —
      // showing a native Dialog while launching the Phone app crashes some Androids
      // after repeated dials (~10). Outcome opens only after dialer return.
      const knownSims = cachedHandsetSims();
      if (knownSims && knownSims.length >= 2) {
        setSimChoices(knownSims);
        setSimTarget(item);
        return;
      }
      void listHandsetSims();
      void placeAuthorizedCall(item, knownSims?.[0]?.subscriptionId ?? null);
    },
    [placeAuthorizedCall],
  );

  const renderItem = useCallback(
    ({ item }: { item: CallingRow }) => (
      <CallingRowCard
        item={item}
        calling={pressingId === item.recordId}
        onCall={onCallRow}
        onAddLead={openQualify}
        onDisqualify={openQualify}
        onCallback={openQualify}
      />
    ),
    [onCallRow, openQualify, pressingId],
  );

  const contentContainerStyle = useMemo(
    () => ({
      paddingBottom: TAB_BAR_SCROLL_PADDING,
      paddingHorizontal: spacing.md,
    }),
    [],
  );

  const [userRefreshing, setUserRefreshing] = useState(false);
  const layoutSampleRef = useRef({
    offset: 0,
    contentHeight: 0,
    viewportHeight: 0,
    headerHeight: 0,
  });
  const renderCountRef = useRef(0);
  const mountCountRef = useRef(0);
  const keyboardOpenRef = useRef(false);
  renderCountRef.current += 1;
  const navigation = useContext(NavigationContext);

  const publishListLayout = useCallback(() => {
    const sheet = activeRef.current ? "outcome" : simTarget ? "sim" : "closed";
    noteCallingListLayout({
      offset: layoutSampleRef.current.offset,
      contentHeight: layoutSampleRef.current.contentHeight,
      viewportHeight: layoutSampleRef.current.viewportHeight,
      headerHeight: layoutSampleRef.current.headerHeight,
      keyboard: keyboardOpenRef.current ? "open" : "closed",
      sheet,
      refreshing: userRefreshing ? "1" : "0",
      order: visibleOrderToken(displayedRef.current),
      renderCount: renderCountRef.current,
      mountCount: mountCountRef.current,
    });
  }, [simTarget, userRefreshing]);

  const onRefresh = useCallback(() => {
    noteCallingListCause("refresh-gesture");
    releaseStructureRef.current = true;
    setStructureEpoch((value) => value + 1);
    setUserRefreshing(true);
    void Promise.all([list.refetch(), stats.refetch(), status.refetch()]).finally(() => {
      setUserRefreshing(false);
    });
  }, [list.refetch, stats.refetch, status.refetch]);

  const refreshControl = useMemo(
    () => (
      <RefreshControl
        refreshing={userRefreshing}
        onRefresh={onRefresh}
        tintColor={colors.primary}
      />
    ),
    [colors.primary, onRefresh, userRefreshing],
  );

  const onListScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      scrollOffsetRef.current = y;
      layoutSampleRef.current.offset = y;
      publishListLayout();
    },
    [publishListLayout],
  );

  const onScrollSettle = useCallback(() => {
    setCallingListEmployeeScroll(false);
    // A settle while a card is collapsing is the jump. Completed cards stay
    // until the employee pulls to refresh or leaves this screen.
    noteCallingListCause("scroll-settle");
    publishListLayout();
  }, [publishListLayout]);

  useEffect(() => {
    mountCountRef.current += 1;
    noteCallingListCause("screen-mount");
    const show = Keyboard.addListener("keyboardDidShow", () => {
      keyboardOpenRef.current = true;
      noteCallingListCause("keyboard-show");
      publishListLayout();
    });
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      keyboardOpenRef.current = false;
      noteCallingListCause("keyboard-hide");
      publishListLayout();
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [publishListLayout]);

  useEffect(() => {
    const nav = navigation as {
      addListener?: (event: string, listener: () => void) => () => void;
    } | null;
    if (!nav?.addListener) return;
    return nav.addListener("blur", () => {
      noteCallingListCause("screen-blur");
      releaseStructureRef.current = true;
      setStructureEpoch((value) => value + 1);
    });
  }, [navigation]);

  useEffect(() => {
    noteCallingListCause(active ? "sheet-open" : "sheet-close");
    publishListLayout();
  }, [active, publishListLayout]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        noteCallingListCause("app-state");
        Keyboard.dismiss();
        persistSnapshot();
        if (pendingDialRef.current) dialerBackgroundRef.current = true;
        return;
      }
      if (next !== "active" || !pendingDialRef.current) return;
      traceStability("dialler-return", {
        sessionId: sessionRef.current,
        recordId: pendingDialRef.current.recordId,
      });
      const waitedMs = Date.now() - dialStartedAtRef.current;
      if (!(dialerBackgroundRef.current || waitedMs >= 2_500)) return;
      const item = pendingDialRef.current;
      const sessionId = sessionRef.current;
      detectedDurationRef.current = null;
      detectedCallLogRef.current = null;
      openOutcomeFor(item);
      void (async () => {
        void requestCustomerCallSync("call-finished");
        const read = await waitForOutgoingCall(item.phone, dialStartedAtRef.current - 5_000);
        const currentId = activeRef.current?.recordId ?? pendingDialRef.current?.recordId;
        if (currentId && currentId !== item.recordId) return;
        if (read.kind === "outgoing" && read.callLogId) {
          const durationSeconds = read.durationSeconds ?? 0;
          detectedDurationRef.current = durationSeconds;
          detectedCallLogRef.current = read.callLogId;
          if (sessionId && evidencePostedRef.current !== read.callLogId) {
            evidencePostedRef.current = read.callLogId;
            const evidence = {
              sessionId,
              callLogId: read.callLogId,
              durationSeconds,
              deviceObservedAt: new Date().toISOString(),
              normalizedCallStart: new Date(dialStartedAtRef.current || Date.now()).toISOString(),
              technicalFailure: false,
              direction: "outgoing" as const,
            };
            try {
              await apiPost("/api/calls/personal-sim/evidence", evidence);
            } catch (error) {
              if (error instanceof ApiRequestError && error.code === "NETWORK_ERROR") {
                await queuePendingPersonalSimEvidence(evidence);
              }
            }
          }
          return;
        }
        // A missing handset row must not discard the status the employee is saving,
        // and it must not invent talk time.
        if (read.kind === "no_match") {
          setMessage(
            "The handset call log was not matched. Save the customer status. Talk time is not changed.",
          );
        }
      })();
    });
    return () => sub.remove();
  }, [openOutcomeFor, persistSnapshot]);

  const saveBlocked =
    (qualifyMode === "disqualify" && disqualifyKey === "other" && notes.trim().length === 0) ||
    (qualifyMode === "lead" && projects.length > 0 && !projectId);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.sm }]}>
      {simTarget ? (
        <Modal
          visible
          animationType="slide"
          onRequestClose={() => {
            dialingRef.current = null;
            setPressingId(null);
            setSimTarget(null);
            setPendingDial(null);
          }}
        >
          <View style={[styles.modal, { paddingTop: insets.top + spacing.md }]}>
            <Text style={styles.title}>Choose the SIM</Text>
            <Text style={styles.sub}>{simTarget.name} will be dialed from the SIM you select.</Text>
            {simChoices.map((sim) => (
              <Pressable
                key={sim.subscriptionId}
                style={styles.option}
                onPress={() => void placeAuthorizedCall(simTarget, sim.subscriptionId)}
              >
                <Text style={styles.chipText}>{sim.label}</Text>
              </Pressable>
            ))}
          </View>
        </Modal>
      ) : null}
      <View testID="calling-banner-slot" style={styles.bannerSlot}>
        {pendingDial && !active && !simTarget ? (
          <Pressable
            testID="calling-log-outcome-banner"
            style={styles.pendingBanner}
            onPress={() => openOutcomeFor(pendingDial)}
          >
            <Text style={styles.pendingBannerText} numberOfLines={2}>
              Call in progress — tap to log outcome for {pendingDial.name}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View testID={`calling-state-${renderState}`} style={{ flex: 1 }}>
        {renderState === "INITIAL_LOADING" ? <ListSkeleton rows={6} /> : null}
        {renderState === "RECOVERABLE_ERROR" ? (
          <View>
            <Text style={styles.sub}>Calling list could not load.</Text>
            <Pressable
              testID="calling-retry"
              onPress={() => void list.refetch()}
              accessibilityRole="button"
            >
              <Text style={styles.chipText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}
        {renderState === "PERMISSION_REQUIRED" ? (
          <Text style={styles.sub}>
            These contacts are not available for this sign-in. The list is not shown.
          </Text>
        ) : null}
        {renderState === "EMPTY" ? (
          <View>
            <Text style={styles.sub}>No calling contacts yet.</Text>
            <Pressable onPress={onRequest} accessibilityRole="button">
              <Text style={styles.chipText}>Request data</Text>
            </Pressable>
          </View>
        ) : null}
        {showsCallingList(renderState) ? (
          <CallingHeaderContext.Provider value={headerModel}>
            <View style={styles.listColumn}>
              <View
                testID="calling-list-header"
                collapsable={false}
                onLayout={(event) => {
                  layoutSampleRef.current.headerHeight = event.nativeEvent.layout.height;
                  noteCallingListCause("header-layout");
                  publishListLayout();
                }}
              >
                <CallingDataListHeader />
              </View>
              <FlatList
                ref={listRef}
                testID="calling-data-list"
                style={styles.list}
                data={rows}
                keyExtractor={callingRowKey}
                contentContainerStyle={contentContainerStyle}
                renderItem={renderItem}
                refreshControl={refreshControl}
                onScroll={onListScroll}
                onScrollBeginDrag={() => setCallingListEmployeeScroll(true)}
                onScrollEndDrag={onScrollSettle}
                onMomentumScrollBegin={() => setCallingListEmployeeScroll(true)}
                onMomentumScrollEnd={onScrollSettle}
                onContentSizeChange={(_width, height) => {
                  layoutSampleRef.current.contentHeight = height;
                  noteCallingListCause("content-size");
                  publishListLayout();
                }}
                onLayout={(event) => {
                  layoutSampleRef.current.viewportHeight = event.nativeEvent.layout.height;
                  noteCallingListCause("viewport");
                  publishListLayout();
                }}
                scrollEventThrottle={64}
                keyboardShouldPersistTaps="handled"
                automaticallyAdjustKeyboardInsets={false}
                overScrollMode="never"
                {...FLAT_LIST_PERF}
                removeClippedSubviews={false}
              />
            </View>
          </CallingHeaderContext.Provider>
        ) : null}
      </View>

      {/* Unmount when hidden — keeping DialogHost alive across dials crashes OEMs. */}
      {active ? (
        <Modal
          visible
          animationType="slide"
          onRequestClose={() => {
            if (sessionRef.current) return;
            setActive(null);
            setQualifyMode(null);
          }}
        >
          <View style={[styles.modal, { paddingTop: insets.top + spacing.md }]}>
            <ScrollView
              style={styles.outcomeScroll}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.outcomeSheet}
            >
              <Text style={styles.title}>
                {qualifyMode === "lead"
                  ? "Add as Lead"
                  : qualifyMode === "disqualify"
                    ? "Disqualify"
                    : qualifyMode === "callback"
                      ? "Schedule Callback"
                      : "How did the call go?"}
              </Text>
              <Text style={styles.sub}>
                {active.name} · {active.phone}
              </Text>
              {qualifyMode == null ? (
                <View style={styles.row}>
                  <Pressable style={styles.call} onPress={() => openQualify(active, "lead")}>
                    <Text style={styles.primaryText}>Add as Lead</Text>
                  </Pressable>
                  <Pressable style={styles.chip} onPress={() => openQualify(active, "disqualify")}>
                    <Text style={styles.chipText}>Disqualify</Text>
                  </Pressable>
                </View>
              ) : null}
              {sessionRef.current ? (
                <Text style={styles.warn}>
                  Choose an outcome to continue. This cannot be skipped.
                </Text>
              ) : (
                <Pressable
                  onPress={() => {
                    setActive(null);
                    setQualifyMode(null);
                  }}
                >
                  <Text style={styles.sub}>Close</Text>
                </Pressable>
              )}
              {qualifyMode === "disqualify"
                ? DISQUALIFY.map(([key, label, outcomeValue]) => (
                    <Pressable
                      key={key}
                      onPress={() => {
                        disqualifyKeyRef.current = key;
                        outcomeRef.current = outcomeValue;
                        setDisqualifyKey(key);
                        setOutcome(outcomeValue);
                      }}
                      style={styles.option}
                    >
                      <Text style={[styles.chipText, disqualifyKey === key && styles.selected]}>
                        {label}
                      </Text>
                    </Pressable>
                  ))
                : qualifyMode == null
                  ? OUTCOMES.map(([value, label]) => (
                      <Pressable
                        key={value}
                        testID={`calling-outcome-${value}`}
                        onPress={() => {
                          outcomeRef.current = value;
                          setOutcome(value);
                        }}
                        style={styles.option}
                      >
                        <Text style={[styles.chipText, outcome === value && styles.selected]}>
                          {label}
                        </Text>
                      </Pressable>
                    ))
                  : null}
              {qualifyMode === "lead" ? (
                <View style={styles.row}>
                  {projects.map((project) => (
                    <Pressable
                      key={project.id}
                      onPress={() => setProjectId(project.id)}
                      style={styles.chip}
                    >
                      <Text style={[styles.chipText, projectId === project.id && styles.selected]}>
                        {project.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {outcome === "callback" || outcome === "interested" ? (
                <View style={{ gap: spacing.sm }}>
                  <Pressable onPress={() => setShowPicker("date")}>
                    <Text style={styles.sub}>Date {callbackAt.toLocaleDateString()}</Text>
                  </Pressable>
                  <Pressable onPress={() => setShowPicker("time")}>
                    <Text style={styles.sub}>Time {callbackAt.toLocaleTimeString()}</Text>
                  </Pressable>
                  {showPicker ? (
                    <DateTimePicker
                      value={callbackAt}
                      mode={showPicker}
                      onChange={(_event, selected) => {
                        if (selected) setCallbackAt(selected);
                        setShowPicker(null);
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
              <TextInput
                value={notes}
                onChangeText={(value) => {
                  notesRef.current = value;
                  setNotes(value);
                }}
                placeholder={
                  qualifyMode === "disqualify" && disqualifyKey === "other"
                    ? "Remarks (required)"
                    : qualifyMode === "lead"
                      ? "Remarks"
                      : "Notes (optional)"
                }
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              <Pressable
                testID="save-calling-outcome"
                style={[
                  styles.primary,
                  (!outcome || saveBlocked || save.isPending) && styles.disabled,
                ]}
                disabled={save.isPending || saveBlocked}
                onPress={() => {
                  if (save.isPending) return;
                  if (!outcomeRef.current) {
                    setMessage("Choose an outcome");
                    return;
                  }
                  save.mutate();
                }}
              >
                <Text style={styles.primaryText}>
                  {save.isPending
                    ? "Saving"
                    : qualifyMode === "lead"
                      ? "Save Lead"
                      : qualifyMode === "disqualify"
                        ? "Save Disqualification"
                        : qualifyMode === "callback"
                          ? "Save Callback"
                          : "Save Outcome"}
                </Text>
              </Pressable>
              {message ? <Text style={styles.sub}>{message}</Text> : null}
            </ScrollView>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function callingRowKey(item: CallingRow) {
  return item.recordId;
}

function visibleOrderToken(rows: readonly CallingRow[]) {
  const ids = rows.map((row) => row.recordId.slice(0, 8)).join(".");
  return `n${rows.length}:${ids}`.slice(0, 80);
}

function CallingListHeader({
  remainingLabel,
  pending,
  retry,
  callbacks,
  contactsRequestedToday,
  maxDailyLimit,
  remainingToday,
  paused,
  resetsAt,
  limitReached,
  search,
  onSearch,
  onCity,
  propertyType,
  onPropertyType,
  onRequest,
  message,
  available,
  attempted,
  connected,
  notConnected,
  interested,
  convertedLeads,
  requesting,
}: HeaderModel) {
  const { colors, styles } = useScreenTheme();

  const requested = contactsRequestedToday;
  const limit = maxDailyLimit || 100;
  return (
    <View style={styles.header}>
      <Text style={styles.title} numberOfLines={1}>
        Calling Data — {remainingLabel} contacts remaining
      </Text>
      <View style={styles.statsBlock}>
        <Text style={styles.sub} numberOfLines={1}>
          Pending {pending} · Attempted {attempted} · Connected {connected} · Not connected{" "}
          {notConnected}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          Interested {interested} · Leads {convertedLeads} · Retry {retry} · Callbacks {callbacks} ·{" "}
          {requested}/{limit} today · {available} available · {remainingToday} left
        </Text>
      </View>
      <TextInput
        value={search}
        onChangeText={onSearch}
        placeholder="Search this calling list"
        placeholderTextColor={colors.textMuted}
        style={styles.searchInput}
      />
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {CITIES.map((item) => (
          <Pressable key={item || "any"} onPress={() => onCity(item)} style={styles.headerChip}>
            <Text style={styles.chipText} numberOfLines={1}>
              {item || "Any city"}
            </Text>
          </Pressable>
        ))}
        {["apartment", "villa", "plot"].map((item) => (
          <Pressable
            key={item}
            onPress={() => onPropertyType(propertyType === item ? null : item)}
            style={styles.headerChip}
          >
            <Text style={styles.chipText} numberOfLines={1}>
              {item}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Pressable
        style={[styles.headerButton, (requesting || limitReached || paused) && styles.disabled]}
        disabled={requesting || limitReached || paused}
        onPress={onRequest}
      >
        <Text style={styles.primaryText} numberOfLines={1}>
          Request Data
        </Text>
      </Pressable>
      <Text style={styles.messageLine} numberOfLines={1}>
        {message ? (
          message
        ) : paused ? (
          "Data requests are paused."
        ) : limitReached && resetsAt ? (
          <DailyResetCountdown resetsAt={resetsAt} limit={limit} />
        ) : (
          " "
        )}
      </Text>
    </View>
  );
}

const CallingRowCard = memo(function CallingRowCard({
  item,
  calling,
  onCall,
  onAddLead,
  onDisqualify,
  onCallback,
}: {
  item: CallingRow;
  calling: boolean;
  onCall: (item: CallingRow) => void;
  onAddLead: (item: CallingRow, mode: "lead") => void;
  onDisqualify: (item: CallingRow, mode: "disqualify") => void;
  onCallback: (item: CallingRow, mode: "callback") => void;
}) {
  const { styles } = useScreenTheme();

  // Freeze the relative time so a parent re-render cannot change row height and shove the list.
  const [assignedLabel] = useState(() => timeSince(item.assignedAt));
  const locked = item.actionable === false;
  return (
    <View style={styles.card} testID={`calling-card-${item.recordId}`}>
      <Text style={styles.name} numberOfLines={1}>
        {item.name}
      </Text>
      <Text style={styles.phone} numberOfLines={1}>
        {item.phone}
      </Text>
      <Text style={styles.sub} numberOfLines={1}>
        {[item.city, item.budget, item.propertyType, item.bedrooms].filter(Boolean).join(" · ")}
      </Text>
      <Text style={styles.badge} numberOfLines={1}>
        {locked ? "Confirmed" : labelFor(item.status)} · attempt {item.callAttempts}/3 ·{" "}
        {assignedLabel}
      </Text>
      <Pressable
        testID={`calling-call-${item.recordId}`}
        style={[styles.call, locked && styles.disabled]}
        disabled={locked}
        onPress={() => onCall(item)}
      >
        <Text style={styles.primaryText}>{calling ? "Calling…" : "Call Now"}</Text>
      </Pressable>
      <View style={styles.row} pointerEvents={locked ? "none" : "auto"}>
        <Pressable
          style={[styles.chip, locked && styles.disabled]}
          disabled={locked}
          onPress={() => onAddLead(item, "lead")}
        >
          <Text style={styles.chipText}>Add as Lead</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, locked && styles.disabled]}
          disabled={locked}
          onPress={() => onDisqualify(item, "disqualify")}
        >
          <Text style={styles.chipText}>Disqualify</Text>
        </Pressable>
        <Pressable
          style={[styles.chip, locked && styles.disabled]}
          disabled={locked}
          onPress={() => onCallback(item, "callback")}
        >
          <Text style={styles.chipText}>Schedule Callback</Text>
        </Pressable>
      </View>
    </View>
  );
});

function DailyResetCountdown({ resetsAt, limit }: { resetsAt: string; limit: number }) {
  const { styles } = useScreenTheme();

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const resetMs = Math.max(0, new Date(resetsAt).getTime() - now);
  return (
    <Text style={styles.warn} numberOfLines={1}>
      Daily allocation limit reached: {limit}/{limit}. Resets at midnight.{" "}
      {formatCountdown(resetMs)}
    </Text>
  );
}

function shiftCallingStats(
  current: CallingStats | undefined,
  previousStatus: string,
  result: { removed?: boolean; callingStatus?: string },
): CallingStats | undefined {
  if (!current) return current;
  const next = { ...current };
  if (previousStatus === "pending") next.pending = Math.max(0, next.pending - 1);
  if (previousStatus === "retry") next.retry = Math.max(0, next.retry - 1);
  if (previousStatus === "callback") next.callbacks = Math.max(0, next.callbacks - 1);
  if (result.removed) next.remaining = Math.max(0, next.remaining - 1);
  else if (result.callingStatus === "retry") next.retry += 1;
  else if (result.callingStatus === "callback") next.callbacks += 1;
  if (result.callingStatus === "interested") {
    next.interested = (next.interested ?? 0) + 1;
    next.convertedLeads = (next.convertedLeads ?? 0) + 1;
  }
  // Connected and not-connected come from the handset call, not from the
  // sales status. The stats refetch replaces those totals after the save.
  next.attempted = (next.attempted ?? 0) + 1;
  return next;
}

function labelFor(status: string) {
  if (status === "pending") return "Not Called";
  if (status === "callback") return "Callback";
  if (status === "retry") return "Retry";
  return status;
}

function timeSince(iso: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function formatCountdown(ms: number) {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}

function createStyles(colors: { [key: string]: string }) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    listColumn: { flex: 1 },
    list: { flex: 1 },
    bannerSlot: {
      height: 52,
      marginHorizontal: spacing.md,
      marginBottom: spacing.sm,
      justifyContent: "center",
    },
    pendingBanner: {
      height: 52,
      borderRadius: radii.md,
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.md,
      justifyContent: "center",
    },
    pendingBannerText: {
      color: colors.onPrimary,
      fontSize: 14,
      fontWeight: "600",
      textAlign: "center",
    },
    header: {
      gap: spacing.xs,
      marginBottom: spacing.sm,
      paddingHorizontal: spacing.md,
    },
    statsBlock: { gap: 2 },
    filterScroll: { height: 40, flexGrow: 0 },
    filterRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    headerButton: {
      height: 40,
      backgroundColor: colors.primary,
      borderRadius: radii.md,
      alignItems: "center",
      justifyContent: "center",
    },
    headerChip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      height: 32,
      justifyContent: "center",
    },
    searchInput: {
      height: 40,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      color: colors.text,
      paddingHorizontal: spacing.sm,
      paddingVertical: 0,
    },
    messageLine: { color: colors.textMuted, fontSize: 13, height: 18 },
    outcomeScroll: { flex: 1 },
    outcomeSheet: { gap: spacing.sm, paddingBottom: spacing.xl },
    title: { ...typography.h2, color: colors.text },
    name: { ...typography.h3, color: colors.text },
    phone: { color: colors.text, fontSize: 18, fontWeight: "700", marginTop: 2 },
    sub: { color: colors.textMuted, fontSize: 13 },
    warn: { color: colors.warning, fontSize: 14 },
    card: {
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      padding: spacing.md,
      marginBottom: spacing.sm,
      gap: 4,
    },
    badge: { color: colors.primaryLight, fontSize: 12, fontWeight: "600" },
    primary: {
      backgroundColor: colors.primary,
      borderRadius: radii.md,
      minHeight: 48,
      paddingVertical: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    call: {
      marginTop: spacing.sm,
      backgroundColor: colors.primary,
      borderRadius: radii.md,
      minHeight: 48,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { color: colors.onPrimary, fontWeight: "700" },
    disabled: { opacity: 0.4 },
    input: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      color: colors.text,
      padding: spacing.sm,
    },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    chip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.pill,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    chipText: { color: colors.text, fontSize: 13 },
    selected: { color: colors.primaryLight, fontWeight: "700" },
    track: { height: 8, backgroundColor: colors.border, borderRadius: 99, overflow: "hidden" },
    fill: { height: 8, backgroundColor: colors.primary },
    modal: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.sm },
    option: { paddingVertical: 8 },
  });
}

function useScreenTheme() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return { colors, styles };
}
