"use client";

import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CallsUserReportRow, CallsUserReportTotals } from "@/hooks/use-reports";
import { formatTalkTime } from "@/lib/format-talk-time";
import { outgoingConnectionRate } from "@propninja/types/call-metrics";
import { callCountAvailability } from "@propninja/types/call-sync";
import { formatDateTimeIst } from "@propninja/types/ist";
import { Button } from "@propninja/ui/button";
import { cn } from "@propninja/ui/lib/utils";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";

const HEADER_CELL =
  "bg-slate-900 text-center text-xs font-semibold uppercase tracking-wide text-white dark:bg-slate-950";
const GROUP_BORDER = "border-l border-slate-300 dark:border-slate-600";
const DATA_CELL =
  "text-center tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-50";
const EMPTY = "—";

type CallsUserReportTableProps = {
  rows: CallsUserReportRow[];
  totals: CallsUserReportTotals;
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  isLoading?: boolean;
  className?: string;
  showDataCentre?: boolean;
};

function formatCount(value: number, hasActivity: boolean) {
  if (!hasActivity) return EMPTY;
  return String(value);
}

function formatDuration(seconds: number, hasActivity: boolean) {
  if (!hasActivity) return EMPTY;
  return formatTalkTime(seconds);
}

function NumericCell({
  value,
  hasActivity,
  className,
}: {
  value: number;
  hasActivity: boolean;
  className?: string;
}) {
  return (
    <TableCell
      className={cn(DATA_CELL, !hasActivity && "font-normal text-muted-foreground", className)}
    >
      {formatCount(value, hasActivity)}
    </TableCell>
  );
}

function TalkTimeCell({
  seconds,
  hasActivity,
  className,
}: {
  seconds: number;
  hasActivity: boolean;
  className?: string;
}) {
  return (
    <TableCell
      className={cn(DATA_CELL, !hasActivity && "font-normal text-muted-foreground", className)}
    >
      {formatDuration(seconds, hasActivity)}
    </TableCell>
  );
}

function ConnectionCell({ answered, outgoing }: { answered: number; outgoing: number }) {
  const rate = outgoingConnectionRate(answered, outgoing);
  return <TableCell className={DATA_CELL}>{rate == null ? EMPTY : `${rate}%`}</TableCell>;
}

function ReportTableHeader({ showDataCentre = false }: { showDataCentre?: boolean }) {
  return (
    <TableHeader className="sticky top-0 z-10">
      <TableRow className="border-0 bg-slate-900 hover:bg-slate-900">
        <TableHead rowSpan={2} className={cn(HEADER_CELL, "min-w-[10rem] text-left align-middle")}>
          User Name
        </TableHead>
        <TableHead colSpan={3} className={cn(HEADER_CELL, "border-b border-slate-700")}>
          Incoming
        </TableHead>
        <TableHead
          colSpan={4}
          className={cn(HEADER_CELL, GROUP_BORDER, "border-b border-slate-700")}
        >
          Outgoing
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, GROUP_BORDER, "align-middle")}>
          Total TalkTime
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
          Avg TalkTime
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
          Min TalkTime
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
          Max TalkTime
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, GROUP_BORDER, "align-middle")}>
          Total Calls
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, GROUP_BORDER, "align-middle")}>
          Site Visits Booked
        </TableHead>
        <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
          Site Visits Conducted
        </TableHead>
        {showDataCentre ? (
          <>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, GROUP_BORDER, "align-middle")}>
              Allocated
            </TableHead>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
              Remaining
            </TableHead>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
              Pending
            </TableHead>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
              Interested
            </TableHead>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
              Converted
            </TableHead>
            <TableHead rowSpan={2} className={cn(HEADER_CELL, "align-middle")}>
              Conversion %
            </TableHead>
          </>
        ) : null}
      </TableRow>
      <TableRow className="border-0 bg-slate-900 hover:bg-slate-900">
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Answered</TableHead>
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Missed</TableHead>
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Total</TableHead>
        <TableHead className={cn(HEADER_CELL, GROUP_BORDER, "font-medium")}>Answered</TableHead>
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Not Connected</TableHead>
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Total</TableHead>
        <TableHead className={cn(HEADER_CELL, "font-medium")}>Connected</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function CallsReportPagination({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-medium text-foreground">
        Showing {start} - {end} of {total} entries
      </p>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={page <= 1}
          onClick={() => onPageChange(1)}
          aria-label="First page"
        >
          <ChevronFirst className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[5rem] text-center text-sm font-semibold tabular-nums text-foreground">
          Page {page} / {totalPages}
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={page >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="Last page"
        >
          <ChevronLast className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function CallsUserReportTableSkeleton({ rowCount }: { rowCount: number }) {
  return (
    <div className="space-y-3">
      <div className="max-h-[min(70vh,42rem)] overflow-auto rounded-md border border-border">
        <Table>
          <ReportTableHeader />
          <TableBody>
            {Array.from({ length: rowCount }, (_, index) => (
              <TableRow key={index}>
                <TableCell>
                  <Skeleton className="h-4 w-28" />
                </TableCell>
                {Array.from({ length: 14 }, (__, cellIndex) => (
                  <TableCell
                    key={cellIndex}
                    className={cn(
                      cellIndex === 3 || cellIndex === 6 || cellIndex === 10 || cellIndex === 11
                        ? GROUP_BORDER
                        : undefined,
                    )}
                  >
                    <Skeleton className="mx-auto h-4 w-10" />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex justify-between gap-4">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-48" />
      </div>
    </div>
  );
}

export function CallsUserReportTable({
  rows,
  totals,
  total,
  page,
  pageSize,
  onPageChange,
  isLoading = false,
  className,
  showDataCentre = false,
}: CallsUserReportTableProps) {
  if (isLoading) {
    return <CallsUserReportTableSkeleton rowCount={pageSize} />;
  }

  if (total === 0) {
    return <p className="text-sm text-muted-foreground">No users match the selected filters.</p>;
  }

  const everyHandsetSynced =
    rows.length > 0 && rows.every((row) => Boolean(row.lastSuccessfulCallSyncAt));
  const totalsAvailability = callCountAvailability({
    totalCalls: totals.totalCalls,
    loaded: true,
    lastSuccessfulSyncAt:
      totals.totalCalls > 0
        ? undefined
        : everyHandsetSynced
          ? (rows[0]?.lastSuccessfulCallSyncAt ?? null)
          : null,
  });
  const totalsHaveActivity = totalsAvailability === "counted" || totalsAvailability === "zero";

  return (
    <div className={cn("space-y-3", className)}>
      <div className="max-h-[min(70vh,42rem)] overflow-auto rounded-md border border-border">
        <Table>
          <ReportTableHeader showDataCentre={showDataCentre} />
          <TableBody>
            {rows.map((row) => {
              const availability = callCountAvailability({
                totalCalls: row.totalCalls,
                loaded: true,
                lastSuccessfulSyncAt: row.lastSuccessfulCallSyncAt ?? null,
              });
              const hasCallActivity = availability === "counted" || availability === "zero";
              return (
                <TableRow key={row.userId} className="hover:bg-muted/50 dark:hover:bg-slate-800/60">
                  <TableCell className="font-semibold text-foreground">
                    {row.userName}
                    {availability === "unsynchronized" ? (
                      <span className="mt-1 block text-xs font-normal normal-case text-amber-700 dark:text-amber-300">
                        Handset not synchronized
                      </span>
                    ) : row.lastSuccessfulCallSyncAt ? (
                      <span className="mt-1 block text-xs font-normal normal-case text-muted-foreground">
                        Synced{" "}
                        {formatDateTimeIst(row.lastSuccessfulCallSyncAt, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </span>
                    ) : null}
                  </TableCell>
                  <NumericCell value={row.incomingAnswered} hasActivity={hasCallActivity} />
                  <NumericCell value={row.incomingMissed} hasActivity={hasCallActivity} />
                  <NumericCell value={row.incomingTotal} hasActivity={hasCallActivity} />
                  <NumericCell
                    value={row.outgoingAnswered}
                    hasActivity={hasCallActivity}
                    className={GROUP_BORDER}
                  />
                  <NumericCell value={row.outgoingNotConnected} hasActivity={hasCallActivity} />
                  <NumericCell value={row.outgoingTotal} hasActivity={hasCallActivity} />
                  <ConnectionCell answered={row.outgoingAnswered} outgoing={row.outgoingTotal} />
                  <TalkTimeCell
                    seconds={row.totalTalkTimeSeconds}
                    hasActivity={hasCallActivity}
                    className={GROUP_BORDER}
                  />
                  <TalkTimeCell seconds={row.avgTalkTimeSeconds} hasActivity={hasCallActivity} />
                  <TalkTimeCell seconds={row.minTalkTimeSeconds} hasActivity={hasCallActivity} />
                  <TalkTimeCell seconds={row.maxTalkTimeSeconds} hasActivity={hasCallActivity} />
                  <NumericCell
                    value={row.totalCalls}
                    hasActivity={hasCallActivity}
                    className={GROUP_BORDER}
                  />
                  <NumericCell value={row.siteVisitsBooked} hasActivity className={GROUP_BORDER} />
                  <NumericCell value={row.siteVisitsConducted} hasActivity />
                  {showDataCentre ? (
                    <>
                      <NumericCell
                        value={row.allocatedToday ?? 0}
                        hasActivity
                        className={GROUP_BORDER}
                      />
                      <NumericCell value={row.remainingQuota ?? 0} hasActivity />
                      <NumericCell value={row.pending ?? 0} hasActivity />
                      <NumericCell value={row.interested ?? 0} hasActivity />
                      <NumericCell value={row.convertedLeads ?? 0} hasActivity />
                      <NumericCell value={row.conversionPercent ?? 0} hasActivity />
                    </>
                  ) : null}
                </TableRow>
              );
            })}
            <TableRow className="border-t-2 bg-slate-100 font-semibold hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800/80">
              <TableCell className="font-bold text-foreground">Total</TableCell>
              <NumericCell value={totals.incomingAnswered} hasActivity={totalsHaveActivity} />
              <NumericCell value={totals.incomingMissed} hasActivity={totalsHaveActivity} />
              <NumericCell value={totals.incomingTotal} hasActivity={totalsHaveActivity} />
              <NumericCell
                value={totals.outgoingAnswered}
                hasActivity={totalsHaveActivity}
                className={GROUP_BORDER}
              />
              <NumericCell value={totals.outgoingNotConnected} hasActivity={totalsHaveActivity} />
              <NumericCell value={totals.outgoingTotal} hasActivity={totalsHaveActivity} />
              <ConnectionCell answered={totals.outgoingAnswered} outgoing={totals.outgoingTotal} />
              <TalkTimeCell
                seconds={totals.totalTalkTimeSeconds}
                hasActivity={totalsHaveActivity}
                className={GROUP_BORDER}
              />
              <TalkTimeCell seconds={totals.avgTalkTimeSeconds} hasActivity={totalsHaveActivity} />
              <TalkTimeCell seconds={totals.minTalkTimeSeconds} hasActivity={totalsHaveActivity} />
              <TalkTimeCell seconds={totals.maxTalkTimeSeconds} hasActivity={totalsHaveActivity} />
              <NumericCell
                value={totals.totalCalls}
                hasActivity={totalsHaveActivity}
                className={GROUP_BORDER}
              />
              <NumericCell value={totals.siteVisitsBooked} hasActivity className={GROUP_BORDER} />
              <NumericCell value={totals.siteVisitsConducted} hasActivity />
              {showDataCentre ? (
                <>
                  <NumericCell
                    value={totals.allocatedToday ?? 0}
                    hasActivity
                    className={GROUP_BORDER}
                  />
                  <NumericCell value={totals.remainingQuota ?? 0} hasActivity />
                  <NumericCell value={totals.pending ?? 0} hasActivity />
                  <NumericCell value={totals.interested ?? 0} hasActivity />
                  <NumericCell value={totals.convertedLeads ?? 0} hasActivity />
                  <NumericCell value={totals.conversionPercent ?? 0} hasActivity />
                </>
              ) : null}
            </TableRow>
          </TableBody>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Rejected incoming customer calls are included in Incoming missed. Site visits booked count
        the visit when it was scheduled. Site visits conducted count a completed visit on its visit
        date. A dash is an unsynchronized or unavailable figure. A zero is a confirmed count.
        Pending handset calls stay on the employee phone until the server confirms them.
      </p>
      {(totals.ambiguousCalls ?? 0) > 0 ? (
        <p className="text-xs text-muted-foreground">
          Unresolved attribution: {totals.ambiguousCalls} call
          {totals.ambiguousCalls === 1 ? "" : "s"} (
          {formatTalkTime(totals.ambiguousTalkTimeSeconds ?? 0)}) match both a sales lead and a Data
          Centre contact. They stay out of Data, Lead, and Combined. Customer numbers are not shown.
        </p>
      ) : null}
      <CallsReportPagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
      />
    </div>
  );
}
