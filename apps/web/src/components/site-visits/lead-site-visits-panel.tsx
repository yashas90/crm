"use client";

import { ScheduleVisitDialog } from "@/components/site-visits/schedule-visit-dialog";
import { VisitDetailSlideOver } from "@/components/site-visits/visit-detail-slide-over";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type SiteVisit,
  formatVisitTime,
  leadSiteVisitsParams,
  useSiteVisits,
  visitStatusColor,
} from "@/hooks/use-site-visits";
import { Button } from "@propninja/ui/button";
import { useState } from "react";

type LeadSiteVisitsPanelProps = {
  leadId: string;
};

export function LeadSiteVisitsPanel({ leadId }: LeadSiteVisitsPanelProps) {
  const visitsQuery = useSiteVisits(leadSiteVisitsParams(leadId), { enabled: Boolean(leadId) });
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [selected, setSelected] = useState<SiteVisit | null>(null);

  const visits = visitsQuery.data?.items ?? [];
  const total = visitsQuery.data?.total ?? visits.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {visitsQuery.isPending
            ? "Loading visits..."
            : visitsQuery.isError
              ? "Site visits unavailable"
              : `${total} visit(s) for this lead`}
        </p>
        <Button size="sm" onClick={() => setScheduleOpen(true)}>
          Schedule Site Visit
        </Button>
      </div>

      {visitsQuery.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : visitsQuery.isError ? (
        <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
          <p className="text-sm text-destructive">Could not load site visits for this lead.</p>
          <Button size="sm" variant="outline" onClick={() => void visitsQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : visits.length === 0 ? (
        <p className="text-sm text-muted-foreground">No site visits scheduled yet.</p>
      ) : (
        <div className="space-y-3">
          {visits.map((visit) => (
            <button
              key={visit.id}
              type="button"
              onClick={() => setSelected(visit)}
              className="flex w-full items-start gap-3 rounded-lg border border-border p-4 text-left transition hover:bg-muted/40"
            >
              <span
                className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: visitStatusColor(visit.status) }}
              />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {visit.visitDate} · {formatVisitTime(visit.visitTime)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {visit.propertyLabel ?? visit.propertyAddress ?? "Property TBD"} ·{" "}
                  {visit.agent?.name ?? "Agent"}
                  {visit.outcome ? ` · ${visit.outcome.replaceAll("_", " ")}` : ""}
                  {visit.durationMinutes ? ` · ${visit.durationMinutes} min` : ""}
                </p>
                {visit.notes ? (
                  <p className="mt-1 text-sm text-muted-foreground">{visit.notes}</p>
                ) : null}
              </div>
            </button>
          ))}
        </div>
      )}

      <ScheduleVisitDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        defaultLeadId={leadId}
      />

      <VisitDetailSlideOver
        visit={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
