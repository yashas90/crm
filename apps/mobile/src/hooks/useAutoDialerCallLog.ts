import type { LogCallInput } from "@/hooks/use-calls";
import {
  type CallReturnInfo,
  type CallSessionContext,
  useCallDurationTracking,
} from "@/hooks/useCallDurationTracking";
import { ApiRequestError } from "@/lib/apiClient";
import { requestCallLogPermission, waitForOutgoingCall } from "@/lib/callLogNative";
import { decideAutoLog, outcomeFromTalkSeconds } from "@/lib/callOutcomeFromTalk";
import { requestCustomerCallSync } from "@/lib/customerCallSyncScheduler";
import { queuePendingPersonalSimEvidence } from "@/lib/pendingPersonalSimEvidence";
import type { CallOutcome } from "@propninja/types/enums";
import { useCallback, useEffect, useRef, useState } from "react";

type DeviceEvidenceInput = {
  sessionId: string;
  callLogId: string;
  durationSeconds: number;
  deviceObservedAt: string;
  normalizedCallStart: string;
  technicalFailure: boolean;
};

type UseAutoDialerCallLogOptions = {
  logCall: (payload: LogCallInput) => Promise<unknown>;
  submitDeviceEvidence?: (input: DeviceEvidenceInput) => Promise<{
    eligible: boolean;
    unverified: boolean;
    callRecordId?: string | null;
  }>;
  onLogged?: (outcome: CallOutcome, meta: AutoLoggedCall) => void;
  onLogError?: (error: unknown) => void;
};

export type PostCallPrompt = {
  /** Connected talk seconds from one matched outgoing Android row. */
  durationSeconds: number;
  /** True when durationSeconds is Android CallLog talk-only (answer → hangup). */
  durationIsTalkOnly: boolean;
  phoneNumber: string;
  leadId: string;
  calledAt: string;
};

/** Result of an automatic (non-editable) call count write. */
export type AutoLoggedCall = {
  leadId: string;
  phoneNumber: string;
  durationSeconds: number;
  durationIsTalkOnly: boolean;
  outcome: CallOutcome;
  /** False when the dialer returned but this call was not added to the report. */
  counted: boolean;
};

export { outcomeFromTalkSeconds as defaultOutcomeFromDuration };

export function resolveTalkSeconds(params: {
  pending: Pick<PostCallPrompt, "durationSeconds" | "durationIsTalkOnly">;
  outcome: CallOutcome;
  ringSeconds?: number;
  talkOverride?: number;
}): number {
  const { pending, outcome, ringSeconds, talkOverride } = params;
  if (outcome !== "answered") return 0;

  // Prefer explicit talk override only when provided by automated pipeline (not agent UI).
  if (talkOverride != null && Number.isFinite(talkOverride) && talkOverride >= 0) {
    return Math.round(talkOverride);
  }

  if (pending.durationIsTalkOnly) {
    return Math.max(0, Math.round(pending.durationSeconds));
  }

  // Wall-clock fallback includes ring — subtract ring to get connected talk time.
  return Math.max(0, Math.round(pending.durationSeconds) - (ringSeconds ?? 0));
}

/**
 * Tracks native dialer sessions. A call is recorded only when one outgoing Android row
 * has positive talk time. A missing or ambiguous read is left unverified.
 *
 * After auto-log, screens may open a lead-status sheet (notes / stage only).
 */
export function useAutoDialerCallLog({
  logCall,
  submitDeviceEvidence,
  onLogged,
  onLogError,
}: UseAutoDialerCallLogOptions) {
  const sessionRef = useRef<CallSessionContext | null>(null);
  const personalSessionRef = useRef<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [autoLoggedCall, setAutoLoggedCall] = useState<AutoLoggedCall | null>(null);
  const loggingRef = useRef(false);
  /** Prevents double-counting the same dial. */
  const callCountedRef = useRef(false);
  const nativeReadGenerationRef = useRef(0);
  const onLoggedRef = useRef(onLogged);
  const onLogErrorRef = useRef(onLogError);
  const logCallRef = useRef(logCall);
  const submitEvidenceRef = useRef(submitDeviceEvidence);
  onLoggedRef.current = onLogged;
  onLogErrorRef.current = onLogError;
  logCallRef.current = logCall;
  submitEvidenceRef.current = submitDeviceEvidence;

  useEffect(() => {
    return () => {
      nativeReadGenerationRef.current += 1;
    };
  }, []);

  const submitCallLog = useCallback(
    async (
      pending: PostCallPrompt,
      outcome: CallOutcome = "answered",
      notes?: string,
      ringSeconds?: number,
      talkOverride?: number,
    ): Promise<boolean> => {
      if (loggingRef.current || callCountedRef.current) return false;
      loggingRef.current = true;
      try {
        const talkSeconds = resolveTalkSeconds({
          pending,
          outcome,
          ringSeconds,
          talkOverride,
        });
        const resolvedOutcome = outcome === "answered" && talkSeconds <= 0 ? "no_answer" : outcome;
        const endedAt = new Date();
        // Persist the connected window (talk start → hangup), not dial-tap → app return.
        const startedAt = new Date(endedAt.getTime() - talkSeconds * 1000);
        await logCallRef.current({
          lead_id: pending.leadId,
          phone_number: pending.phoneNumber,
          direction: "outgoing",
          duration_seconds: talkSeconds,
          started_at: startedAt.toISOString(),
          ended_at: endedAt.toISOString(),
          outcome: resolvedOutcome,
          notes,
          ring_seconds: ringSeconds,
          source: "mobile-auto",
        });
        callCountedRef.current = true;
        const meta: AutoLoggedCall = {
          leadId: pending.leadId,
          phoneNumber: pending.phoneNumber,
          durationSeconds: talkSeconds,
          durationIsTalkOnly: pending.durationIsTalkOnly,
          outcome: resolvedOutcome,
          counted: true,
        };
        setAutoLoggedCall(meta);
        onLoggedRef.current?.(resolvedOutcome, meta);
        return true;
      } catch (error) {
        onLogErrorRef.current?.(error);
        throw error;
      } finally {
        loggingRef.current = false;
      }
    },
    [],
  );

  const talkAbortRef = useRef<AbortController | null>(null);

  const handleReturn = useCallback(
    (info: CallReturnInfo) => {
      void requestCustomerCallSync("call-finished");
      const context = sessionRef.current;
      if (!context) return;
      sessionRef.current = null;

      const calledAt = info.calledAt;
      const callStartMs = new Date(calledAt).getTime();
      const generation = ++nativeReadGenerationRef.current;

      talkAbortRef.current?.abort();
      const abort = new AbortController();
      talkAbortRef.current = abort;

      const openStatusSheet = (outcome: CallOutcome, durationSeconds: number, counted: boolean) => {
        const meta: AutoLoggedCall = {
          leadId: context.leadId,
          phoneNumber: context.phoneNumber,
          durationSeconds,
          durationIsTalkOnly: true,
          outcome,
          counted,
        };
        if (counted) setAutoLoggedCall(meta);
        onLoggedRef.current?.(outcome, meta);
      };

      const readCall = () =>
        waitForOutgoingCall(context.phoneNumber, callStartMs - 5_000, undefined, abort.signal);

      void readCall().then(async (firstRead) => {
        void requestCustomerCallSync("call-finished");
        if (generation !== nativeReadGenerationRef.current || abort.signal.aborted) return;
        let read = firstRead;
        if (read.kind === "permission_denied") {
          const granted = await requestCallLogPermission({ allowSkip: true });
          if (generation !== nativeReadGenerationRef.current || abort.signal.aborted) return;
          if (granted) read = await readCall();
          if (generation !== nativeReadGenerationRef.current || abort.signal.aborted) return;
        }
        const sessionId = personalSessionRef.current;
        if (sessionId && read.kind === "outgoing" && read.callLogId && submitEvidenceRef.current) {
          const observed = new Date().toISOString();
          const evidence = {
            sessionId,
            callLogId: read.callLogId,
            durationSeconds: read.durationSeconds ?? 0,
            deviceObservedAt: observed,
            normalizedCallStart: calledAt,
            technicalFailure: false,
          };
          let result: { eligible: boolean; unverified: boolean; callRecordId?: string | null };
          try {
            result = await submitEvidenceRef.current(evidence);
          } catch (error) {
            onLogErrorRef.current?.(error);
            if (error instanceof ApiRequestError && error.code === "NETWORK_ERROR") {
              await queuePendingPersonalSimEvidence(evidence);
              setVerificationMessage(
                "Call evidence is saved on this phone and will upload when the connection returns.",
              );
            } else {
              setVerificationMessage("Call evidence was not saved. You can retry from the lead.");
            }
            openStatusSheet(
              outcomeFromTalkSeconds(read.durationSeconds ?? 0),
              read.durationSeconds ?? 0,
              false,
            );
            return;
          }
          const decision = decideAutoLog(read);
          const reported = Boolean(result.callRecordId);
          if (reported && decision.log) {
            setVerificationMessage(
              decision.outcome === "answered"
                ? "Device reported a connected duration. That does not prove a person answered."
                : "Recorded as dialled and not connected. It does not count as a verified contact.",
            );
            openStatusSheet(decision.outcome, decision.durationSeconds, true);
            return;
          }
          setVerificationMessage(
            result.unverified
              ? "Call not verified. No operational record was created."
              : "Device reported a connected duration. That does not prove a person answered.",
          );
          openStatusSheet(
            decision.log ? decision.outcome : "no_answer",
            read.durationSeconds ?? 0,
            false,
          );
          return;
        }
        if (sessionId && read.kind !== "outgoing") {
          setVerificationMessage("Call not verified. No device evidence was submitted.");
          openStatusSheet("no_answer", 0, false);
          return;
        }
        const decision = decideAutoLog(read);
        if (!decision.log) {
          openStatusSheet("no_answer", read.durationSeconds ?? 0, false);
          return;
        }
        const pending: PostCallPrompt = {
          durationSeconds: decision.durationSeconds,
          durationIsTalkOnly: true,
          phoneNumber: context.phoneNumber,
          leadId: context.leadId,
          calledAt,
        };
        void submitCallLog(pending, decision.outcome).catch(() => {
          openStatusSheet(decision.outcome, decision.durationSeconds, false);
        });
      });
    },
    [submitCallLog],
  );

  const { beginCall: trackCall, clearCallSession } = useCallDurationTracking({
    onReturn: handleReturn,
  });

  const beginCall = useCallback(
    (context: CallSessionContext, sessionId?: string | null) => {
      talkAbortRef.current?.abort();
      talkAbortRef.current = null;
      nativeReadGenerationRef.current += 1;
      sessionRef.current = context;
      personalSessionRef.current = sessionId ?? null;
      callCountedRef.current = false;
      setAutoLoggedCall(null);
      setVerificationMessage(null);
      trackCall(context);
    },
    [trackCall],
  );

  const clearAutoLoggedCall = useCallback(() => {
    talkAbortRef.current?.abort();
    talkAbortRef.current = null;
    setAutoLoggedCall(null);
    clearCallSession();
  }, [clearCallSession]);

  /** @deprecated Prefer clearAutoLoggedCall — kept for screen compatibility. */
  const dismissPostCall = useCallback(() => {
    clearAutoLoggedCall();
  }, [clearAutoLoggedCall]);

  /**
   * @deprecated Manual confirm removed — calls auto-log on dialer return.
   * Kept so older screens/tests compile; no-ops if already counted.
   */
  const confirmLog = useCallback(
    async (outcome: CallOutcome, notes?: string, ringSeconds?: number, talkSeconds?: number) => {
      // No pending prompt in auto mode — already logged or nothing to do.
      if (callCountedRef.current) return;
      void outcome;
      void notes;
      void ringSeconds;
      void talkSeconds;
    },
    [],
  );

  return {
    beginCall,
    verificationMessage,
    /** Set after a successful automatic call count write. */
    autoLoggedCall,
    clearAutoLoggedCall,
    dismissPostCall,
    submitCallLog,
    isLogging: loggingRef.current,
    // Legacy aliases — post-call metric modal removed; always null / false.
    postCallPrompt: null as PostCallPrompt | null,
    isPostCallPrompt: false,
    pendingLog: null as PostCallPrompt | null,
    isPendingLog: false,
    dismissPending: dismissPostCall,
    confirmLog,
    review: null,
    dismissReview: dismissPostCall,
    isReviewOpen: false,
  };
}
