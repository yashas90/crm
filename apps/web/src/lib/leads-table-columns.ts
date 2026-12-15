export type LeadsTableColumnId =
  | "leadId"
  | "name"
  | "enquiryAt"
  | "crmReceivedAt"
  | "assignedTo"
  | "source"
  | "campaign"
  | "status"
  | "score"
  | "project"
  | "nextFollowup"
  | "actions";

export type LeadsColumnVisibility = Record<LeadsTableColumnId, boolean>;

export const LEADS_TABLE_COLUMNS: { id: LeadsTableColumnId; label: string }[] = [
  { id: "leadId", label: "Lead ID" },
  { id: "name", label: "Lead Name" },
  { id: "enquiryAt", label: "Enquiry Date and Time" },
  { id: "crmReceivedAt", label: "CRM Received Date and Time" },
  { id: "assignedTo", label: "Assigned Employee" },
  { id: "source", label: "Lead Source" },
  { id: "campaign", label: "Campaign" },
  { id: "status", label: "Lead Status" },
  { id: "score", label: "Score" },
  { id: "project", label: "Project" },
  { id: "nextFollowup", label: "Follow-up" },
  { id: "actions", label: "Actions" },
];

export const DEFAULT_LEADS_COLUMN_VISIBILITY: LeadsColumnVisibility = {
  leadId: true,
  name: true,
  enquiryAt: true,
  crmReceivedAt: true,
  assignedTo: true,
  source: true,
  campaign: true,
  status: true,
  score: true,
  project: true,
  nextFollowup: true,
  actions: true,
};

export function defaultLeadsColumnVisibility(): LeadsColumnVisibility {
  return { ...DEFAULT_LEADS_COLUMN_VISIBILITY };
}

export function visibleLeadsColumnCount(columns: LeadsColumnVisibility) {
  return LEADS_TABLE_COLUMNS.filter((column) => columns[column.id]).length;
}
