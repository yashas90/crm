"use client";

import { EmptyState } from "@/components/common/empty-state";
import { LeadNoteModal } from "@/components/leads/lead-note-modal";
import { LeadScoreBadge } from "@/components/leads/lead-score-badge";
import { LeadsTablePagination } from "@/components/leads/leads-table-pagination";
import { LeadSlaBadge } from "@/components/sla/lead-sla-badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { LeadRow } from "@/hooks/use-leads";
import { HighlightText } from "@/lib/highlight-text";
import { formatLeadSourceDisplay } from "@/lib/lead-sources";
import { getLeadStatusDisplay } from "@/lib/lead-status-display";
import type { LeadsColumnVisibility } from "@/lib/leads-table-columns";
import {
  DEFAULT_LEADS_COLUMN_VISIBILITY,
  visibleLeadsColumnCount,
} from "@/lib/leads-table-columns";
import { formatDateTimeIst } from "@propninja/types/ist";
import { cn } from "@propninja/ui/lib/utils";
import {
  Eye,
  Mail,
  MessageCircle,
  MessageSquare,
  Pencil,
  Phone,
  StickyNote,
  Users,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";

const LEADS_TABLE_ROW_STRIPING =
  "odd:bg-muted/25 even:bg-background dark:odd:bg-slate-800/50 dark:even:bg-slate-900/30";
const LEADS_TABLE_ROW_HOVER = "hover:bg-[#204060]/5 hover:shadow-sm dark:hover:bg-slate-800/70";

function campaignLabel(lead: LeadRow): string {
  if (lead.campaignName?.trim()) return lead.campaignName.trim();
  const fields = lead.customFields;
  const name = fields?.campaignName ?? fields?.campaign;
  return typeof name === "string" && name.trim() ? name.trim() : "—";
}

type LeadsTableProps = {
  leads: LeadRow[];
  onEdit: (lead: LeadRow) => void;
  onAddLead?: () => void;
  filtersActive?: boolean;
  onClearFilters?: () => void;
  isLoading?: boolean;
  columnsToShow?: LeadsColumnVisibility;
  page?: number;
  pageSize?: number;
  total?: number;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: readonly number[];
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  highlightQuery?: string;
  showSlaColumn?: boolean;
  slaInactiveDays?: number;
  focusedId?: string | null;
  onFocusLead?: (leadId: string) => void;
  onScrollAtTop?: (atTop: boolean) => void;
  scrollToTopSignal?: number;
};

type ActionIconButtonProps = {
  icon: ReactNode;
  label: string;
  className: string;
  onClick?: () => void;
  disabled?: boolean;
};

function ActionIconButton({ icon, label, className, onClick, disabled }: ActionIconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.();
      }}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-md text-white shadow-sm transition-opacity",
        className,
        disabled ? "cursor-not-allowed opacity-45" : "hover:opacity-90",
      )}
    >
      {icon}
    </button>
  );
}

function LeadsTableBodySkeleton({
  rows,
  columnsToShow,
  showSlaColumn,
}: {
  rows: number;
  columnsToShow: LeadsColumnVisibility;
  showSlaColumn?: boolean;
}) {
  const colCount = 1 + visibleLeadsColumnCount(columnsToShow) + (showSlaColumn ? 1 : 0);

  return (
    <>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <TableRow key={`lead-skeleton-${rowIndex}`} className={LEADS_TABLE_ROW_STRIPING}>
          {Array.from({ length: colCount }, (__, cellIndex) => (
            <TableCell key={`lead-skeleton-${rowIndex}-${cellIndex}`}>
              <Skeleton className="h-5 w-full max-w-[12rem]" />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

type LeadsTableRowProps = {
  lead: LeadRow;
  index: number;
  columnsToShow: LeadsColumnVisibility;
  isSelected: boolean;
  onToggleSelect: (leadId: string) => void;
  onEdit: (lead: LeadRow) => void;
  onView: (leadId: string) => void;
  onNotes: (lead: LeadRow) => void;
  highlightQuery?: string;
  showSlaColumn?: boolean;
  slaInactiveDays?: number;
  focused?: boolean;
  onFocus?: (leadId: string) => void;
};

const LeadsTableRow = memo(function LeadsTableRow({
  lead,
  index,
  columnsToShow,
  isSelected,
  onToggleSelect,
  onEdit,
  onView,
  onNotes,
  highlightQuery,
  showSlaColumn,
  slaInactiveDays,
  focused,
  onFocus,
}: LeadsTableRowProps) {
  const status = getLeadStatusDisplay(lead);
  const fullName = `${lead.firstName} ${lead.lastName}`.trim();

  return (
    <TableRow
      className={cn(
        "h-auto cursor-pointer border-b transition-colors duration-150",
        LEADS_TABLE_ROW_STRIPING,
        LEADS_TABLE_ROW_HOVER,
        isSelected && "bg-[#204060]/10 dark:bg-primary/20",
        focused && "outline outline-2 -outline-offset-2 outline-primary",
      )}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest("button, a, input, label, select")) return;
        if (onFocus) onFocus(lead.id);
        else onView(lead.id);
      }}
    >
      <TableCell className="leads-cell-fit" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          className="h-4 w-4 rounded border-input"
          checked={isSelected}
          onChange={() => onToggleSelect(lead.id)}
          aria-label={`Select ${fullName}`}
        />
      </TableCell>

      {columnsToShow.leadId ? (
        <TableCell className="font-mono text-sm font-semibold text-primary" title={lead.leadCode}>
          <HighlightText text={lead.leadCode} query={highlightQuery} />
        </TableCell>
      ) : null}

      {columnsToShow.name ? (
        <TableCell>
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#204060] to-[#2d5a8a] text-[11px] font-bold text-white">
              {fullName
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className="truncate font-medium text-slate-800 dark:text-white"
                title={fullName}
              >
                <HighlightText text={fullName} query={highlightQuery} />
              </span>
              {status.primary === "New" ? (
                <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-700 dark:text-violet-300">
                  New
                </span>
              ) : null}
            </div>
          </div>
        </TableCell>
      ) : null}

      {columnsToShow.enquiryAt ? (
        <TableCell className="whitespace-nowrap text-xs text-foreground">
          {formatDateTimeIst(lead.enquiryAt ?? lead.createdAt)}
        </TableCell>
      ) : null}

      {columnsToShow.crmReceivedAt ? (
        <TableCell className="whitespace-nowrap text-xs text-foreground">
          {formatDateTimeIst(lead.crmReceivedAt ?? lead.createdAt)}
        </TableCell>
      ) : null}

      {columnsToShow.assignedTo ? (
        <TableCell
          className="text-sm text-foreground"
          title={lead.assignedUser?.name ?? "Unassigned"}
        >
          {lead.assignedUser?.name ?? "Unassigned"}
        </TableCell>
      ) : null}

      {columnsToShow.source ? (
        <TableCell
          className="text-sm text-foreground"
          title={formatLeadSourceDisplay(lead.leadSource)}
        >
          {formatLeadSourceDisplay(lead.leadSource)}
        </TableCell>
      ) : null}

      {columnsToShow.campaign ? (
        <TableCell
          className="max-w-[10rem] truncate text-sm text-foreground"
          title={campaignLabel(lead)}
        >
          {campaignLabel(lead)}
        </TableCell>
      ) : null}

      {columnsToShow.status ? (
        <TableCell>
          <span
            className={cn(
              "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
              status.primaryClass,
            )}
          >
            {status.primary}
          </span>
        </TableCell>
      ) : null}

      {showSlaColumn ? (
        <TableCell>
          <LeadSlaBadge lead={lead} thresholdDays={slaInactiveDays} />
        </TableCell>
      ) : null}

      {columnsToShow.score ? (
        <TableCell>
          {typeof lead.score === "number" ? (
            <LeadScoreBadge score={lead.score} showPoints />
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>
      ) : null}

      {columnsToShow.project ? (
        <TableCell className="text-sm text-foreground" title={lead.projectName ?? undefined}>
          {lead.projectName ?? "—"}
        </TableCell>
      ) : null}

      {columnsToShow.nextFollowup ? (
        <TableCell
          className="text-sm text-foreground"
          title={
            lead.nextFollowupAt
              ? new Date(lead.nextFollowupAt).toLocaleString("en-IN")
              : "No follow-up"
          }
        >
          {lead.nextFollowupAt
            ? new Date(lead.nextFollowupAt).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
              })
            : "—"}
        </TableCell>
      ) : null}

      {columnsToShow.actions ? (
        <TableCell className="leads-cell-fit text-right">
          <div className="flex flex-nowrap justify-end gap-1">
            <ActionIconButton
              icon={<Pencil className="h-3.5 w-3.5" />}
              label={`Edit lead ${fullName}`}
              className="bg-emerald-500"
              onClick={() => onEdit(lead)}
            />
            <ActionIconButton
              icon={<Eye className="h-3.5 w-3.5" />}
              label={`View lead ${fullName}`}
              className="bg-blue-500"
              onClick={() => onView(lead.id)}
            />
            <ActionIconButton
              icon={<Phone className="h-3.5 w-3.5" />}
              label={`Call ${fullName} (available on mobile app)`}
              className="bg-amber-500"
              disabled
            />
            <ActionIconButton
              icon={<MessageSquare className="h-3.5 w-3.5" />}
              label={`SMS ${fullName} (available on mobile app)`}
              className="bg-cyan-500"
              disabled
            />
            <ActionIconButton
              icon={<MessageCircle className="h-3.5 w-3.5" />}
              label={`WhatsApp ${fullName} (available on mobile app)`}
              className="bg-green-600"
              disabled
            />
            <ActionIconButton
              icon={<Mail className="h-3.5 w-3.5" />}
              label={`Email ${fullName} (available on mobile app)`}
              className="bg-sky-500"
              disabled
            />
            <ActionIconButton
              icon={<StickyNote className="h-3.5 w-3.5" />}
              label={`Add note for ${fullName}`}
              className="bg-indigo-500"
              onClick={() => onNotes(lead)}
            />
          </div>
        </TableCell>
      ) : null}
    </TableRow>
  );
});

function LeadsTableHeader({
  columnsToShow,
  allOnPageSelected,
  onToggleAll,
  showSlaColumn,
}: {
  columnsToShow: LeadsColumnVisibility;
  allOnPageSelected: boolean;
  onToggleAll: () => void;
  showSlaColumn?: boolean;
}) {
  return (
    <TableHeader className="sticky top-0 z-10 bg-muted/95">
      <TableRow className="border-b hover:bg-transparent">
        <TableHead className="leads-cell-fit sticky top-0 z-10 w-10 bg-muted">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-input"
            checked={allOnPageSelected}
            onChange={onToggleAll}
            aria-label="Select all leads on this page"
          />
        </TableHead>
        {columnsToShow.leadId ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Lead ID</TableHead>
        ) : null}
        {columnsToShow.name ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Lead Name</TableHead>
        ) : null}
        {columnsToShow.enquiryAt ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Enquiry Date and Time</TableHead>
        ) : null}
        {columnsToShow.crmReceivedAt ? (
          <TableHead className="sticky top-0 z-10 bg-muted">CRM Received Date and Time</TableHead>
        ) : null}
        {columnsToShow.assignedTo ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Assigned Employee</TableHead>
        ) : null}
        {columnsToShow.source ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Lead Source</TableHead>
        ) : null}
        {columnsToShow.campaign ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Campaign</TableHead>
        ) : null}
        {columnsToShow.status ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Lead Status</TableHead>
        ) : null}
        {showSlaColumn ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Inactive</TableHead>
        ) : null}
        {columnsToShow.score ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Score</TableHead>
        ) : null}
        {columnsToShow.project ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Project</TableHead>
        ) : null}
        {columnsToShow.nextFollowup ? (
          <TableHead className="sticky top-0 z-10 bg-muted">Follow-up</TableHead>
        ) : null}
        {columnsToShow.actions ? (
          <TableHead className="leads-cell-fit sticky top-0 z-10 bg-muted text-right">
            Actions
          </TableHead>
        ) : null}
      </TableRow>
    </TableHeader>
  );
}

export const LeadsTable = memo(function LeadsTable({
  leads,
  onEdit,
  onAddLead,
  filtersActive = false,
  onClearFilters,
  isLoading = false,
  columnsToShow = DEFAULT_LEADS_COLUMN_VISIBILITY,
  page = 1,
  pageSize = 10,
  total,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions,
  selectedIds,
  onSelectionChange,
  highlightQuery,
  showSlaColumn = false,
  slaInactiveDays,
  focusedId,
  onFocusLead,
  onScrollAtTop,
  scrollToTopSignal = 0,
}: LeadsTableProps) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [internalSelected, setInternalSelected] = useState<string[]>([]);
  const [noteTarget, setNoteTarget] = useState<LeadRow | null>(null);

  const selectionControlled = selectedIds !== undefined && onSelectionChange !== undefined;
  const selected = selectionControlled ? selectedIds : internalSelected;
  const setSelected = selectionControlled ? onSelectionChange : setInternalSelected;

  const allOnPageSelected = leads.length > 0 && leads.every((lead) => selected.includes(lead.id));
  const totalCount = total ?? leads.length;
  const showEmpty = !isLoading && leads.length === 0;

  const visibleIds = useMemo(() => new Set(leads.map((lead) => lead.id)), [leads]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);

  useEffect(() => {
    if (!scrollToTopSignal) return;
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = 0;
    onScrollAtTop?.(true);
  }, [onScrollAtTop, scrollToTopSignal]);

  const toggleOne = useCallback(
    (leadId: string) => {
      setSelected(
        selectedSet.has(leadId) ? selected.filter((id) => id !== leadId) : [...selected, leadId],
      );
    },
    [selected, selectedSet, setSelected],
  );

  const toggleAllOnPage = useCallback(() => {
    if (allOnPageSelected) {
      setSelected(selected.filter((id) => !visibleIds.has(id)));
      return;
    }
    const merged = new Set(selected);
    for (const lead of leads) {
      merged.add(lead.id);
    }
    setSelected([...merged]);
  }, [allOnPageSelected, leads, selected, setSelected, visibleIds]);

  const handleView = useCallback((leadId: string) => router.push(`/leads/${leadId}`), [router]);
  const handleNotes = useCallback((lead: LeadRow) => setNoteTarget(lead), []);

  if (showEmpty) {
    return (
      <EmptyState
        title={showSlaColumn ? "No SLA breaches" : "No matching leads"}
        description={
          showSlaColumn
            ? "All active pipeline leads have recent engagement within the selected inactivity threshold."
            : "Try clearing filters or the CSV upload chip, or add a new lead to get started."
        }
        actionLabel={filtersActive ? "Clear Filters" : showSlaColumn ? undefined : "Add Lead"}
        onActionClick={filtersActive ? onClearFilters : showSlaColumn ? undefined : onAddLead}
        icon={<Users className="h-7 w-7" />}
      />
    );
  }

  return (
    <>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/10">
        <div
          ref={scrollRef}
          data-testid="leads-table-scroll"
          aria-label="Leads table"
          className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain focus:outline-none"
          onScroll={(event) => onScrollAtTop?.(event.currentTarget.scrollTop < 48)}
          // The table is the only scrollport, so it must be keyboard-focusable.
          // biome-ignore lint/a11y/noNoninteractiveTabindex: leads scroll container
          tabIndex={0}
        >
          <Table embedded aria-busy={isLoading} aria-label="Leads">
            <LeadsTableHeader
              columnsToShow={columnsToShow}
              allOnPageSelected={allOnPageSelected}
              onToggleAll={toggleAllOnPage}
              showSlaColumn={showSlaColumn}
            />
            <TableBody>
              {isLoading ? (
                <LeadsTableBodySkeleton
                  rows={pageSize}
                  columnsToShow={columnsToShow}
                  showSlaColumn={showSlaColumn}
                />
              ) : (
                leads.map((lead, index) => (
                  <LeadsTableRow
                    key={lead.id}
                    lead={lead}
                    index={index}
                    columnsToShow={columnsToShow}
                    isSelected={selectedSet.has(lead.id)}
                    onToggleSelect={toggleOne}
                    onEdit={onEdit}
                    onView={handleView}
                    onNotes={handleNotes}
                    highlightQuery={highlightQuery}
                    showSlaColumn={showSlaColumn}
                    slaInactiveDays={slaInactiveDays}
                    focused={focusedId === lead.id}
                    onFocus={onFocusLead}
                  />
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {onPageChange ? (
          <div className="shrink-0 border-t border-border bg-muted/10 px-3 py-2">
            <LeadsTablePagination
              page={page}
              pageSize={pageSize}
              total={totalCount}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
              pageSizeOptions={pageSizeOptions}
            />
          </div>
        ) : null}
      </div>

      {noteTarget ? (
        <LeadNoteModal
          lead={noteTarget}
          open
          onOpenChange={(open) => {
            if (!open) setNoteTarget(null);
          }}
        />
      ) : null}
    </>
  );
});
