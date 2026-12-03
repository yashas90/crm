/** 409 body for an existing phone. The id is included only when the caller may open that lead. */
export function duplicateLeadErrorBody(input: {
  canViewExisting: boolean;
  existingLeadId?: string;
}) {
  const message = "Lead with this phone already exists";
  if (!input.canViewExisting || !input.existingLeadId) {
    return { code: "LEAD_DUPLICATE_PHONE" as const, message };
  }
  return {
    code: "LEAD_DUPLICATE_PHONE" as const,
    message,
    details: { existingLeadId: input.existingLeadId },
  };
}
