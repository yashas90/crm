export type LeadsTableColumnId =
  | "leadId"
  | "name"
  | "assignedTo"
  | "source"
  | "status"
  | "score"
  | "project"
  | "nextFollowup"
  | "actions";

export type LeadsColumnVisibility = Record<LeadsTableColumnId, boolean>;

export const LEADS_TABLE_COLUMNS: { id: LeadsTableColumnId; label: string }[] = [
  { id: "leadId", label: "Lead ID" },
  { id: "name", label: "Lead Name" },
  { id: "assignedTo", label: "Assigned To" },
  { id: "source", label: "Source" },
  { id: "status", label: "Status" },
  { id: "score", label: "Score" },
  { id: "project", label: "Project(s)" },
  { id: "nextFollowup", label: "Follow-up" },
  { id: "actions", label: "Actions" },
];

export const DEFAULT_LEADS_COLUMN_VISIBILITY: LeadsColumnVisibility = {
  leadId: true,
  name: true,
  assignedTo: true,
  source: true,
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
