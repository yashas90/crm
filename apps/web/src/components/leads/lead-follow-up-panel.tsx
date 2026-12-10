"use client";

import { useLeadFollowUpHistory, useUpdateLeadFollowUp } from "@/hooks/use-follow-ups";
import { type SiteVisit, leadSiteVisitsParams, useSiteVisits } from "@/hooks/use-site-visits";
import { apiGet } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { formatRelativeTime } from "@/lib/relative-time";
import {
  formatDateTimeIst,
  parseDatetimeLocalAsIst,
  toDatetimeLocalIst,
} from "@propninja/types/ist";
import { isEligibleUpcomingVisit, visitStart } from "@propninja/types/site-visit-tracking";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

type LeadFollowUpPanelProps = {
  leadId: string;
  customerName: string;
  leadStatus: string;
  lastContactedAt: string | null;
  nextFollowupAt: string | null;
  followUpCount?: number;
};

function upcomingVisit(leadId: string, visits: SiteVisit[] | undefined) {
  return (visits ?? []).find((visit) =>
    isEligibleUpcomingVisit(
      {
        leadId: visit.leadId,
        status: visit.status,
        visitDate: visit.visitDate,
        visitTime: visit.visitTime,
      },
      leadId,
    ),
  );
}

export function LeadFollowUpPanel({
  leadId,
  customerName,
  leadStatus,
  lastContactedAt,
  nextFollowupAt,
  followUpCount,
}: LeadFollowUpPanelProps) {
  const updateFollowUp = useUpdateLeadFollowUp(leadId);
  const { data: history } = useLeadFollowUpHistory(leadId);
  const visits = useSiteVisits(leadSiteVisitsParams(leadId));
  const eligible = upcomingVisit(leadId, visits.data?.items);
  const [nextAt, setNextAt] = useState(toDatetimeLocalIst(nextFollowupAt));
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [exceptionHours, setExceptionHours] = useState("48");
  const covered = leadStatus === "qualified" || leadStatus === "negotiation";
  const exceptions = useQuery({
    queryKey: ["leads", leadId, "follow-up-exceptions"],
    queryFn: () =>
      apiGet<{
        currentException: {
          reason: string;
          expiresAt: string;
        } | null;
        items: Array<{
          id: string;
          reason: string;
          createdAt: string;
          expiresAt: string;
          effective: boolean;
          resolvedAt: string | null;
          resolutionActor: string | null;
          resolutionReason: string | null;
        }>;
        total: number;
      }>(`/api/leads/${leadId}/follow-up-exceptions`),
    enabled: Boolean(leadId),
  });

  async function saveFollowUp(markComplete: boolean) {
    if (!nextAt || updateFollowUp.isPending) return;
    setMessage(null);
    setSaved(false);
    try {
      const hours = Number(exceptionHours);
      await updateFollowUp.mutateAsync({
        nextFollowupAt: parseDatetimeLocalAsIst(nextAt),
        markComplete,
        ...(exceptionReason.trim()
          ? { exceptionReason: exceptionReason.trim(), exceptionDurationHours: hours }
          : {}),
      });
      setSaved(true);
      void exceptions.refetch();
    } catch (error) {
      setMessage(getErrorMessage(error, "Could not save the follow-up."));
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200/80 bg-card p-4 dark:border-white/10">
      <div>
        <h3 className="text-sm font-semibold">Follow-up</h3>
        <p className="text-xs text-muted-foreground">
          {customerName} · {leadStatus.replaceAll("_", " ")} ·{" "}
          {followUpCount == null ? "completed count unavailable" : `${followUpCount} completed`}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Last contacted</p>
          <p className="text-sm">
            {lastContactedAt ? formatRelativeTime(lastContactedAt) : "Never"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Next follow-up</p>
          <p className="text-sm">
            {nextFollowupAt
              ? formatDateTimeIst(nextFollowupAt, { dateStyle: "medium", timeStyle: "short" })
              : "Not set"}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="next-followup">Schedule next follow-up</Label>
        <Input
          id="next-followup"
          type="datetime-local"
          value={nextAt}
          onChange={(event) => {
            setNextAt(event.target.value);
            setSaved(false);
          }}
        />
        {eligible ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">
              Upcoming visit {eligible.visitDate} {eligible.visitTime} can satisfy a qualified lead.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                const start = visitStart(eligible.visitDate, eligible.visitTime);
                setNextAt(toDatetimeLocalIst(start.toISOString()));
                setSaved(false);
              }}
            >
              Use upcoming visit
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No upcoming scheduled visit on this lead.</p>
        )}
        <div className="space-y-1">
          <Label htmlFor="follow-up-exception">Exception reason</Label>
          <Input
            id="follow-up-exception"
            value={exceptionReason}
            onChange={(event) => setExceptionReason(event.target.value)}
            maxLength={1000}
            placeholder="Required only when no future follow-up or visit"
          />
          <Label htmlFor="follow-up-hours">Duration (hours)</Label>
          <Input
            id="follow-up-hours"
            type="number"
            min={1}
            max={168}
            step={1}
            value={exceptionHours}
            onChange={(event) => setExceptionHours(event.target.value)}
          />
          {exceptions.isLoading ? (
            <p className="text-xs text-muted-foreground">Loading exception history...</p>
          ) : null}
          {exceptions.isError ? (
            <p role="alert" className="text-xs text-destructive">
              Exception history could not be loaded.
            </p>
          ) : null}
          {exceptions.data?.currentException ? (
            <p className="text-xs text-muted-foreground">
              Current exception “{exceptions.data.currentException.reason}” expires{" "}
              {formatDateTimeIst(exceptions.data.currentException.expiresAt, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              .{" "}
              {Math.max(
                0,
                Math.ceil(
                  (new Date(exceptions.data.currentException.expiresAt).getTime() - Date.now()) /
                    3_600_000,
                ),
              )}{" "}
              hours remaining.
            </p>
          ) : exceptions.data ? (
            <p className="text-xs text-muted-foreground">No effective exception.</p>
          ) : null}
          {exceptions.data && exceptions.data.items.length === 0 ? (
            <p className="text-xs text-muted-foreground">No exception history.</p>
          ) : null}
          {exceptions.data?.items.map((item) => (
            <p key={item.id} className="text-xs text-muted-foreground">
              {item.effective ? "Active" : item.resolvedAt ? "Closed" : "Expired"} · {item.reason}
              {item.resolutionReason
                ? ` · ${item.resolutionReason} (${item.resolutionActor ?? "unknown"})`
                : ""}
            </p>
          ))}
        </div>
        {covered ? (
          <p className="text-sm text-muted-foreground">
            Completing this follow-up needs a future time, an upcoming visit, or an exception.
          </p>
        ) : null}
        {message ? (
          <p role="alert" className="text-sm text-destructive">
            {message}
          </p>
        ) : null}
        {saved ? <p className="text-sm text-emerald-700 dark:text-emerald-300">Saved.</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void saveFollowUp(false)}
            disabled={!nextAt || updateFollowUp.isPending}
          >
            {updateFollowUp.isPending ? "Saving..." : "Save"}
          </Button>
          <Button
            size="sm"
            onClick={() => void saveFollowUp(true)}
            disabled={!nextAt || updateFollowUp.isPending}
          >
            {updateFollowUp.isPending ? "Saving..." : "Mark done + set next"}
          </Button>
        </div>
      </div>

      {history && history.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-semibold uppercase text-muted-foreground">Follow-up history</p>
          <ul className="space-y-2 text-sm">
            {history.map((item) => (
              <li key={item.id} className="rounded-lg bg-muted/30 px-3 py-2">
                <p className="font-medium">
                  {formatDateTimeIst(item.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                </p>
                <p className="text-xs text-muted-foreground">
                  {item.userName ?? "Agent"}
                  {typeof item.metadata?.nextFollowupAt === "string"
                    ? ` · Next: ${new Date(item.metadata.nextFollowupAt).toLocaleDateString("en-IN")}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
