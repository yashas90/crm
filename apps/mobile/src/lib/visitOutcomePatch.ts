import { validateVisitSlot } from "@propninja/types/site-visit-tracking";

export type VisitOutcomeAction =
  | { action: "done"; projectId: string | null }
  | { action: "reschedule"; reason: string; visitDate: string; visitTime: string }
  | { action: "cancel"; reason: string };

export function buildVisitOutcomePatch(
  input: VisitOutcomeAction,
): { ok: true; payload: Record<string, unknown> } | { ok: false; message: string } {
  if (input.action === "done") {
    if (!input.projectId) {
      return { ok: false, message: "This visit has no project, so it cannot be marked done." };
    }
    return {
      ok: true,
      payload: { status: "completed", projectId: input.projectId },
    };
  }

  const reason = input.reason.trim();
  if (!reason) {
    return { ok: false, message: "Enter a reason." };
  }

  if (input.action === "cancel") {
    return {
      ok: true,
      payload: { status: "cancelled", outcomeNote: reason },
    };
  }

  const slotError = validateVisitSlot(input.visitDate, input.visitTime);
  if (slotError) return { ok: false, message: slotError };
  return {
    ok: true,
    payload: {
      visitDate: input.visitDate,
      visitTime: input.visitTime,
      outcomeNote: reason,
    },
  };
}
