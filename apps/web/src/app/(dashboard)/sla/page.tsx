"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { SlaBreachedTable } from "@/components/sla/sla-breached-table";
import { SlaFlaggedBanner, SlaSummaryCards } from "@/components/sla/sla-summary-cards";
import { usePermissions } from "@/hooks/use-permissions";
import { useSlaBreached, useSlaSummary } from "@/hooks/use-sla";
import { useUsers } from "@/hooks/use-users";
import { SLA_DEFAULT_INACTIVE_DAYS } from "@/lib/sla";
import { LEAD_STATUSES } from "@propninja/types/enums";
import { Button } from "@propninja/ui/button";
import { Label } from "@propninja/ui/label";
import { cn } from "@propninja/ui/lib/utils";
import { RefreshCw, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

const selectClass =
  "flex h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default function SlaPage() {
  const { isAdmin, isManager } = usePermissions();
  const canFilterAgent = isAdmin || isManager;

  const [inactiveDays, setInactiveDays] = useState(SLA_DEFAULT_INACTIVE_DAYS);
  const [status, setStatus] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [page, setPage] = useState(1);

  const summary = useSlaSummary();
  const breached = useSlaBreached(
    {
      inactiveDays,
      status: status || undefined,
      assignedTo: assignedTo || undefined,
      page,
      pageSize: 20,
    },
    { enabled: true },
  );

  const { data: users } = useUsers(undefined, { enabled: canFilterAgent });
  const agents = useMemo(
    () => (users ?? []).filter((u) => u.role === "agent" || u.role === "manager"),
    [users],
  );

  function handleThresholdSelect(days: number) {
    setInactiveDays(days);
    setPage(1);
  }

  function handleRefresh() {
    void summary.refetch();
    void breached.refetch();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Lead SLA"
        description={`Active pipeline leads with no calls, notes, or updates. Default breach threshold is ${SLA_DEFAULT_INACTIVE_DAYS} days of inactivity.`}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/leads?scope=sla&inactive_days=${inactiveDays}`}>
                <Users className="mr-2 h-4 w-4" />
                Reassign on Leads
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={summary.isFetching || breached.isFetching}
              onClick={handleRefresh}
            >
              <RefreshCw
                className={cn(
                  "mr-2 h-4 w-4",
                  (summary.isFetching || breached.isFetching) && "animate-spin",
                )}
              />
              Refresh
            </Button>
          </>
        }
      />

      <SlaFlaggedBanner flagged={summary.data?.flagged} isLoading={summary.isLoading} />

      <PagePanel
        title="Breach summary"
        description="Counts for the inactivity windows already returned."
      >
        <SlaSummaryCards
          summary={summary.data}
          isLoading={summary.isLoading}
          selectedDays={inactiveDays}
          onSelectDays={handleThresholdSelect}
        />
      </PagePanel>

      <PagePanel title="Filters" description="Narrow the breached list before you reassign.">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="sla-threshold">Inactivity threshold</Label>
            <select
              id="sla-threshold"
              className={selectClass}
              value={inactiveDays}
              onChange={(e) => {
                setInactiveDays(Number(e.target.value));
                setPage(1);
              }}
            >
              <option value={1}>1+ day</option>
              <option value={3}>3+ days (default SLA)</option>
              <option value={7}>7+ days</option>
              <option value={14}>14+ days (critical)</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sla-status">Lead status</Label>
            <select
              id="sla-status"
              className={selectClass}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All active stages</option>
              {LEAD_STATUSES.filter((s) =>
                ["new", "contacted", "qualified", "negotiation"].includes(s),
              ).map((value) => (
                <option key={value} value={value}>
                  {value.charAt(0).toUpperCase() + value.slice(1)}
                </option>
              ))}
            </select>
          </div>

          {canFilterAgent ? (
            <div className="space-y-2">
              <Label htmlFor="sla-agent">Assigned agent</Label>
              <select
                id="sla-agent"
                className={selectClass}
                value={assignedTo}
                onChange={(e) => {
                  setAssignedTo(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All agents</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </PagePanel>

      <PagePanel title="Breached leads" description="Leads past the selected inactivity threshold.">
        <SlaBreachedTable
          items={breached.data?.items ?? []}
          total={breached.data?.total ?? 0}
          page={page}
          pageSize={breached.data?.pageSize ?? 20}
          isLoading={breached.isLoading}
          onPageChange={setPage}
        />
      </PagePanel>
    </div>
  );
}
