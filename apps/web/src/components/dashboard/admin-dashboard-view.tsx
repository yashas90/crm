"use client";

import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { PagePanel } from "@/components/layout/page-header";
import { CallingReportFreshness } from "@/components/reports/calling-report-freshness";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type AdminDashboardPeriod,
  type AdminOverview,
  useAdminOverview,
} from "@/hooks/use-admin-overview";
import { useSession } from "@/hooks/use-session";
import { getSession } from "@/lib/auth";
import { isForbiddenError } from "@/lib/query-errors";
import { callCountAvailability } from "@propninja/types/call-sync";
import { formatDateTimeIst } from "@propninja/types/ist";
import { formatINR } from "@propninja/types/money";
import Link from "next/link";
import { useState } from "react";

const PERIOD_OPTIONS: { value: AdminDashboardPeriod; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "quarter", label: "This quarter" },
];

type DraftFilters = { period: AdminDashboardPeriod; source: string };

const DEFAULT_FILTERS: DraftFilters = { period: "today", source: "" };

function firstNameOf(name: string | undefined) {
  const token = name?.trim().split(/\s+/)[0];
  return token || "there";
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  return `${hours}h ${minutes}m ${secs}s`;
}

function selectClassName() {
  return "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 shadow-sm dark:border-white/10 dark:bg-slate-900 dark:text-slate-100";
}

export function AdminDashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-9 w-72" />
      </div>
      <div className="grid gap-3 xl:grid-cols-5">
        <Skeleton className="h-56 xl:col-span-3" />
        <Skeleton className="h-56 xl:col-span-2" />
      </div>
      <Skeleton className="h-44 w-full" />
      <div className="grid gap-3 lg:grid-cols-3">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

function DashboardBody({
  data,
  updating,
  updatedAt,
  onRefresh,
}: {
  data: AdminOverview;
  updating: boolean;
  updatedAt: number;
  onRefresh: () => void;
}) {
  const decisions: { href: string; title: string; detail: string; tone: string }[] = [];
  for (const reminder of data.reminders) {
    decisions.push({
      href: reminder.kind === "site_visit" ? "/site-visits" : "/tasks",
      title: reminder.title,
      detail: `${reminder.subtitle} · ${formatDateTimeIst(reminder.at, { dateStyle: "medium", timeStyle: "short" })}`,
      tone: reminder.kind === "follow_up" ? "Follow-up" : "Visit",
    });
  }
  if (data.drivers.pending.count > 0) {
    decisions.push({
      href: "/pipeline",
      title: "Open pipeline",
      detail: `${data.drivers.pending.count} pending in ${data.label}`,
      tone: "Pipeline",
    });
  }
  if (data.drivers.newLeads.count > 0) {
    decisions.push({
      href: "/leads",
      title: "New leads",
      detail: `${data.drivers.newLeads.count} received in ${data.label}`,
      tone: "Leads",
    });
  }
  if (data.drivers.siteVisits.count > 0) {
    decisions.push({
      href: "/site-visits",
      title: "Site visits",
      detail: `${data.drivers.siteVisits.count} in ${data.label}`,
      tone: "Visits",
    });
  }
  decisions.push({
    href: "/reports/revenue",
    title: "Recognized revenue",
    detail: `${formatINR(data.revenue.total.amount)} collected in the recognized-revenue total`,
    tone: "Revenue",
  });
  decisions.push({
    href: "/bookings",
    title: "Closures",
    detail: `${data.drivers.closed.count} closed in ${data.label}`,
    tone: "Bookings",
  });

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <section aria-label="Needs a decision" className="space-y-2">
        <h2 className="text-sm font-semibold">Needs a decision</h2>
        {decisions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in this period needs a decision.</p>
        ) : (
          decisions.map((item) => (
            <Link
              key={`${item.href}-${item.title}`}
              href={item.href}
              className="block rounded-lg border border-border bg-card px-3 py-2"
            >
              <span className="text-xs font-medium text-muted-foreground">{item.tone}</span>
              <span className="mt-1 block text-sm font-semibold">{item.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{item.detail}</span>
            </Link>
          ))
        )}
        <p className="text-xs text-muted-foreground">
          Recognized revenue is collected closure revenue. Property sale value is not shown here.
          {updating ? " Updating…" : ""}
        </p>
      </section>
      <section aria-label="Team performance" className="min-w-0 space-y-3">
        <CallingReportFreshness updatedAt={updatedAt} fetching={updating} onRefresh={onRefresh} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <p className="rounded-lg border border-border px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">New leads</span>
            {data.drivers.newLeads.count}
          </p>
          <p className="rounded-lg border border-border px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">Visits</span>
            {data.drivers.siteVisits.count}
          </p>
          <p className="rounded-lg border border-border px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">Closed</span>
            {data.drivers.closed.count}
          </p>
          <p className="rounded-lg border border-border px-3 py-2 text-sm">
            <span className="block text-xs text-muted-foreground">Pending</span>
            {data.drivers.pending.count}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-3 font-medium">Person</th>
                <th className="py-2 pr-3 font-medium">Calls</th>
                <th className="py-2 pr-3 font-medium">Connected</th>
                <th className="py-2 pr-3 font-medium">Talk time</th>
                <th className="py-2 font-medium">Handset sync</th>
              </tr>
            </thead>
            <tbody>
              {data.agentTalktime.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-sm text-muted-foreground">
                    No calls are in this snapshot. A handset that has not synchronized can still add
                    calls. This is not a confirmed zero for every employee.
                  </td>
                </tr>
              ) : (
                data.agentTalktime.map((row) => {
                  const availability = callCountAvailability({
                    totalCalls: row.totalCalls,
                    loaded: true,
                    lastSuccessfulSyncAt: row.lastSuccessfulCallSyncAt ?? null,
                  });
                  return (
                    <tr key={row.userId} className="border-t border-border">
                      <td className="py-2 pr-3">
                        <Link className="underline" href="/reports/calls">
                          {row.name}
                        </Link>
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {availability === "unsynchronized" ? "—" : row.totalCalls}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{row.connected}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {formatDuration(row.totalDurationSeconds)}
                      </td>
                      <td className="py-2 text-xs text-muted-foreground">
                        {row.lastSuccessfulCallSyncAt
                          ? formatDateTimeIst(row.lastSuccessfulCallSyncAt, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })
                          : "Not synchronized"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

type AdminDashboardViewProps = {
  enabled: boolean;
};

export function AdminDashboardView({ enabled }: AdminDashboardViewProps) {
  const { session } = useSession();
  const [draft, setDraft] = useState<DraftFilters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<DraftFilters>(DEFAULT_FILTERS);
  const overview = useAdminOverview(applied.period, applied.source, enabled);
  const firstName = firstNameOf(session?.name ?? getSession()?.name);
  const data = overview.data;

  if (overview.isError && isForbiddenError(overview.error)) {
    return (
      <AccessDeniedEmptyState description="This dashboard is limited to admins and managers." />
    );
  }

  return (
    <div className="space-y-4">
      <PagePanel
        title={`Welcome back, ${firstName}`}
        description={`Real-time sales performance${data?.scope === "team" ? " · team" : ""}${overview.isFetching && data ? " · Updating…" : ""}`}
        actions={
          <>
            <select
              className={selectClassName()}
              value={draft.period}
              aria-label="Period"
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  period: event.target.value as AdminDashboardPeriod,
                }))
              }
            >
              {PERIOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className={selectClassName()}
              value={draft.source}
              aria-label="Lead source"
              onChange={(event) =>
                setDraft((current) => ({ ...current, source: event.target.value }))
              }
            >
              <option value="">All sources</option>
              {(data?.sourceOptions ?? [])
                .concat(
                  draft.source && !data?.sourceOptions?.includes(draft.source)
                    ? [draft.source]
                    : [],
                )
                .map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="h-9 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground"
              onClick={() => {
                setDraft(DEFAULT_FILTERS);
                setApplied(DEFAULT_FILTERS);
              }}
            >
              Reset
            </button>
            <button
              type="button"
              className="h-9 rounded-lg bg-[#204060] px-3 text-sm font-medium text-white"
              onClick={() => {
                if (draft.period === applied.period && draft.source === applied.source) {
                  void overview.refetch();
                  return;
                }
                setApplied(draft);
              }}
            >
              Apply
            </button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Period and source apply to the figures below. Recognized revenue stays separate from
          property sale value.
        </p>
      </PagePanel>

      {overview.isLoading && !data ? <AdminDashboardSkeleton /> : null}

      {overview.isError && !isForbiddenError(overview.error) ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center dark:border-white/10 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
            Couldn't load the dashboard
          </p>
          <button
            type="button"
            className="mt-3 text-sm font-medium text-[#204060] underline"
            onClick={() => void overview.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}

      {data ? (
        <DashboardBody
          data={data}
          updating={overview.isFetching}
          updatedAt={overview.dataUpdatedAt}
          onRefresh={() => void overview.refetch()}
        />
      ) : null}
    </div>
  );
}
