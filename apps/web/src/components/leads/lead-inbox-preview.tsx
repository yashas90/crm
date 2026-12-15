"use client";

import { useCalls, useLead } from "@/hooks/use-leads";
import Link from "next/link";

export function LeadInboxPreview({ leadId }: { leadId: string | null }) {
  const leadQuery = useLead(leadId ?? "");
  const calls = useCalls({ lead_id: leadId ?? "" });
  const lead = leadQuery.data;

  if (!leadId) {
    return (
      <aside className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
        Select a lead to see the customer, the next follow-up, and recent activity.
      </aside>
    );
  }

  if (leadQuery.isLoading && !lead) {
    return <aside className="text-sm text-muted-foreground">Loading customer…</aside>;
  }

  if (leadQuery.isError || !lead) {
    return (
      <aside className="space-y-2 text-sm">
        <p>This customer could not be loaded.</p>
        <button type="button" className="underline" onClick={() => void leadQuery.refetch()}>
          Try again
        </button>
      </aside>
    );
  }

  const name = `${lead.firstName} ${lead.lastName}`.trim();
  const activityHasCalls = (lead.activities ?? []).some((activity) => /call/i.test(activity.type));
  const timeline = [
    ...(lead.activities ?? []).map((activity) => ({
      id: activity.id,
      at: activity.createdAt,
      label: activity.type,
      detail: activity.userName ?? "",
    })),
    ...(activityHasCalls
      ? []
      : (calls.data?.items ?? []).map((call) => ({
          id: call.id,
          at: call.startedAt,
          label: call.direction === "incoming" ? "Incoming call" : "Outgoing call",
          detail: `${call.status} · ${call.durationSeconds}s`,
        }))),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  return (
    <aside aria-label="Selected customer" className="space-y-3">
      <div>
        <p className="text-xs text-muted-foreground">{lead.leadCode}</p>
        <h2 className="text-lg font-semibold">{name}</h2>
        <p className="text-sm text-muted-foreground">
          {lead.leadStatus}
          {lead.assignedUser?.name ? ` · ${lead.assignedUser.name}` : " · Unassigned"}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 text-sm">
        {lead.phone ? (
          <a
            className="rounded-full bg-primary px-3 py-1 text-primary-foreground"
            href={`tel:${lead.phone}`}
          >
            Call
          </a>
        ) : null}
        <Link className="rounded-full border border-border px-3 py-1" href={`/leads/${lead.id}`}>
          Open full lead
        </Link>
        <Link
          className="rounded-full border border-border px-3 py-1"
          href={`/leads/${lead.id}#follow-up`}
        >
          Follow-up
        </Link>
      </div>
      <p className="text-sm">
        <span className="text-muted-foreground">Next follow-up </span>
        {lead.nextFollowupAt
          ? new Date(lead.nextFollowupAt).toLocaleString("en-IN")
          : "None scheduled"}
      </p>
      <p className="text-sm">
        <span className="text-muted-foreground">Project </span>
        {lead.projectName?.trim() || "No project"}
      </p>
      {lead.notes ? <p className="text-sm">{lead.notes}</p> : null}
      <div>
        <h3 className="text-sm font-semibold">Activity</h3>
        {timeline.length === 0 ? (
          <p className="text-sm text-muted-foreground">No calls or activity on this lead yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {timeline.slice(0, 8).map((item) => (
              <li key={item.id} className="border-b border-border pb-2 text-sm">
                <span className="font-medium">{item.label}</span>
                <span className="block text-xs text-muted-foreground">
                  {new Date(item.at).toLocaleString("en-IN")}
                  {item.detail ? ` · ${item.detail}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
