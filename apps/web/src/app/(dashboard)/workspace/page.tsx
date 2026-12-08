"use client";

import { useSession } from "@/hooks/use-session";
import { apiGet } from "@/lib/apiClient";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@propninja/ui/card";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState } from "react";

type Progress = {
  configured: boolean;
  target: number | null;
  actual: number | null;
  actualState?: "value" | "unavailable";
  remaining: number | null;
  percent: number | null;
  state?: string;
};

type Workspace = {
  scope: "personal" | "team";
  date: string;
  month: string;
  truncated: boolean;
  kpis: {
    assignedToday: number;
    activeLeads: number;
    newLeads: number;
    unattended: number;
    overdueFollowUps: number;
    followUpsToday: number;
    callsLoggedToday: number;
    eligibleAnsweredToday: number;
    eligibleTalkSecondsToday: number;
    bookingsThisMonth: number;
    salesValueThisMonth: number;
  };
  targets: {
    mandatoryDailyAssessment?: boolean;
    pendingDaily?: string | null;
    pendingMonthly?: string | null;
    dailyCalls: Progress;
    dailyTalkSeconds: Progress;
    dailyFollowUps: Progress;
    dailyVisits: Progress;
    monthlyCalls: Progress;
    monthlyVisits: Progress;
    monthlyBookings: Progress;
    monthlyRevenue: Progress;
  };
  queue: {
    items: {
      leadId: string;
      leadCode: string;
      name: string;
      phone: string | null;
      status: string;
      projectName: string | null;
      nextFollowupAt: string | null;
      minBudget: number | null;
      maxBudget: number | null;
      bhk: string | null;
      reason: string;
      reasonLabel: string;
    }[];
    total: number;
    page: number;
    pageSize: number;
  };
  followUps: { leadId: string; leadCode: string; name: string; status: string; at: string }[];
  visitOps?: {
    todayScheduled: number;
    upcoming: number;
    pendingConfirmation: number;
    completedToday: number;
    completedMonth: number;
    missed: number;
    cancelled: number;
    rescheduled: number;
    upcomingWeekend: number;
    needsFollowUp: number;
  };
  visits: {
    id: string;
    leadId: string;
    name: string;
    projectName: string | null;
    visitDate: string;
    visitTime: string;
    status: string;
    confirmed: boolean;
    agentName: string;
  }[];
  activity: { id: string; type: string; at: string; leadId: string; name: string }[];
  notifications: { id: string; type: string; at: string; read: boolean }[];
  escalations: { leadId: string; leadCode: string; name: string; escalatedAt: string }[];
  team: { userId: string; name: string; unattended: number; overdueFollowUps: number }[];
  calling: { mode: string; webEntry: string };
};

const REASONS = [
  ["", "All reasons"],
  ["escalation", "Escalations"],
  ["overdue_follow_up", "Overdue follow-ups"],
  ["unattended", "Unattended"],
  ["due_today", "Due today"],
  ["missing_next_action", "Missing next action"],
  ["site_visit_today", "Visit today"],
  ["new_assigned", "New assigned"],
] as const;

function talkLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m ${rest}s`;
}

function money(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);
}

function when(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function workspacePath(input: {
  scope: "personal" | "team";
  q: string;
  reason: string;
  sort: string;
  page: number;
}) {
  const params = new URLSearchParams();
  params.set("scope", input.scope);
  params.set("sort", input.sort);
  params.set("page", String(input.page));
  params.set("pageSize", "20");
  if (input.q.trim()) params.set("q", input.q.trim());
  if (input.reason) params.set("reason", input.reason);
  return `/api/dashboard/workspace?${params.toString()}`;
}

function Kpi({ label, value }: { label: string; value: string | number }) {
  return (
    <Card className="rounded-xl">
      <CardContent className="px-4 py-3">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}

function TargetRow({ label, metric }: { label: string; metric: Progress }) {
  return (
    <div className="grid grid-cols-5 gap-2 border-b py-2 text-sm last:border-0">
      <span>{label}</span>
      <span className="tabular-nums">{metric.configured ? metric.target : "Not set"}</span>
      <span className="tabular-nums">
        {metric.actualState === "unavailable" ? "Unavailable" : (metric.actual ?? "—")}
      </span>
      <span className="tabular-nums">{metric.remaining ?? "—"}</span>
      <span className="tabular-nums">{metric.percent == null ? "—" : `${metric.percent}%`}</span>
    </div>
  );
}

export default function SalesWorkspacePage() {
  const { session, ready } = useSession();
  const canSeeTeam = session?.role === "admin" || session?.role === "manager";
  const [scope, setScope] = useState<"personal" | "team">("personal");
  const [q, setQ] = useState("");
  const [submittedQ, setSubmittedQ] = useState("");
  const [reason, setReason] = useState("");
  const [sort, setSort] = useState("priority");
  const [page, setPage] = useState(1);

  const path = useMemo(
    () => workspacePath({ scope, q: submittedQ, reason, sort, page }),
    [scope, submittedQ, reason, sort, page],
  );

  const workspace = useQuery({
    queryKey: ["sales-workspace", path],
    queryFn: () => apiGet<Workspace>(path),
    enabled: ready && Boolean(session),
  });

  const data = workspace.data;
  const pages = data ? Math.max(1, Math.ceil(data.queue.total / data.queue.pageSize)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Sales workspace</h1>
          <p className="text-sm text-muted-foreground">
            {data
              ? `${data.date} · ${data.month}`
              : "Today's book, follow-ups, visits, and targets"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSeeTeam ? (
            <Button
              type="button"
              variant={scope === "team" ? "default" : "outline"}
              onClick={() => {
                setScope((current) => (current === "team" ? "personal" : "team"));
                setPage(1);
              }}
            >
              {scope === "team" ? "Showing team" : "Show team"}
            </Button>
          ) : null}
          <Button type="button" variant="outline" asChild>
            <Link href="/leads">Leads</Link>
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link href="/site-visits">Site visits</Link>
          </Button>
        </div>
      </div>

      {workspace.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading workspace…</p>
      ) : null}
      {workspace.isError ? (
        <Card>
          <CardContent className="space-y-3 py-4">
            <p className="text-sm">The workspace could not be loaded.</p>
            <Button type="button" variant="outline" onClick={() => void workspace.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Assigned today" value={data.kpis.assignedToday} />
            <Kpi label="Active leads" value={data.kpis.activeLeads} />
            <Kpi label="New leads" value={data.kpis.newLeads} />
            <Kpi label="Unattended" value={data.kpis.unattended} />
            <Kpi label="Overdue follow-ups" value={data.kpis.overdueFollowUps} />
            <Kpi label="Follow-ups today" value={data.kpis.followUpsToday} />
            <Kpi label="Calls logged today" value={data.kpis.callsLoggedToday} />
            <Kpi label="Eligible answered" value={data.kpis.eligibleAnsweredToday} />
            <Kpi label="Eligible talk time" value={talkLabel(data.kpis.eligibleTalkSecondsToday)} />
            <Kpi label="Bookings this month" value={data.kpis.bookingsThisMonth} />
            <Kpi label="Won estimated value" value={money(data.kpis.salesValueThisMonth)} />
            <Kpi label="Open escalations" value={data.escalations.length} />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Personal SIM calling</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>
                Call from your own SIM. A web entry stays unverified unless approved device evidence
                is attached. Nothing here dials a customer automatically.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" asChild>
                  <Link href="/leaderboard">Leaderboard</Link>
                </Button>
                <Button type="button" variant="outline" asChild>
                  <Link href="/performance">Performance</Link>
                </Button>
                <Button type="button" variant="outline" asChild>
                  <Link href="/tcf">TCF</Link>
                </Button>
                <Button type="button" variant="outline" asChild>
                  <Link href="/incentives">Incentives</Link>
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Priority queue</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSubmittedQ(q);
                  setPage(1);
                }}
              >
                <input
                  value={q}
                  onChange={(event) => setQ(event.target.value)}
                  placeholder="Search name, phone, or code"
                  aria-label="Search the action queue"
                  className="h-9 min-w-56 flex-1 rounded-md border bg-background px-3 text-sm"
                />
                <select
                  aria-label="Filter by reason"
                  value={reason}
                  onChange={(event) => {
                    setReason(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                >
                  {REASONS.map(([value, label]) => (
                    <option key={value || "all"} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort the action queue"
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    setPage(1);
                  }}
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                >
                  <option value="priority">Priority</option>
                  <option value="follow_up">Follow-up time</option>
                  <option value="name">Name</option>
                </select>
                <Button type="submit" variant="outline">
                  Search
                </Button>
              </form>

              {data.queue.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nothing in this queue needs attention.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Lead</th>
                        <th className="py-2 pr-3 font-medium">Why</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium">Next</th>
                        <th className="py-2 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.queue.items.map((item) => (
                        <tr key={item.leadId} className="border-t">
                          <td className="py-2 pr-3">
                            <div className="font-medium">{item.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {item.leadCode || "No code"}
                              {item.projectName ? ` · ${item.projectName}` : ""}
                              {item.bhk ? ` · ${item.bhk}` : ""}
                            </div>
                          </td>
                          <td className="py-2 pr-3">{item.reasonLabel}</td>
                          <td className="py-2 pr-3">{item.status}</td>
                          <td className="py-2 pr-3">{when(item.nextFollowupAt)}</td>
                          <td className="py-2">
                            <div className="flex flex-wrap gap-2">
                              {item.phone ? (
                                <a className="underline" href={`tel:${item.phone}`}>
                                  Call
                                </a>
                              ) : null}
                              <Link className="underline" href={`/leads/${item.leadId}`}>
                                Open
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {data.queue.total} leads · page {data.queue.page} of {pages}
                </span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= pages}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Follow-ups</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground">
                  Complete, reschedule, and exception updates stay on the lead. Qualified and
                  negotiation leads still need an eligible next action.
                </p>
                {data.followUps.length === 0 ? (
                  <p className="text-muted-foreground">No follow-ups in the next seven days.</p>
                ) : (
                  data.followUps.map((item) => (
                    <div key={`${item.leadId}-${item.at}`} className="flex justify-between gap-3">
                      <Link className="underline" href={`/leads/${item.leadId}`}>
                        {item.name}
                      </Link>
                      <span className="text-muted-foreground">{when(item.at)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Site visits</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-muted-foreground">
                  Customer confirmation stays manual. This list does not confirm a visit.
                </p>
                {data.visitOps ? (
                  <p>
                    Today {data.visitOps.todayScheduled} scheduled ·{" "}
                    {data.visitOps.pendingConfirmation} awaiting confirmation ·{" "}
                    {data.visitOps.completedToday} completed · {data.visitOps.missed} missed this
                    month · {data.visitOps.needsFollowUp} need a follow-up ·{" "}
                    {data.visitOps.upcomingWeekend} upcoming weekend
                  </p>
                ) : null}
                {data.visits.length === 0 ? (
                  <p className="text-muted-foreground">No visits in the next two weeks.</p>
                ) : (
                  data.visits.map((visit) => (
                    <div key={visit.id} className="border-b py-2 last:border-0">
                      <div className="flex justify-between gap-3">
                        <Link className="underline" href={`/leads/${visit.leadId}`}>
                          {visit.name}
                        </Link>
                        <span>
                          {visit.visitDate} {visit.visitTime}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {visit.status}
                        {visit.confirmed ? " · confirmed" : " · confirmation pending"}
                        {visit.projectName ? ` · ${visit.projectName}` : ""}
                        {` · ${visit.agentName}`}
                      </p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Targets</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground md:grid-cols-5">
                <span>Target</span>
                <span>Set</span>
                <span>Actual</span>
                <span>Remaining</span>
                <span>Achievement</span>
              </div>
              <TargetRow label="Daily attempts" metric={data.targets.dailyCalls} />
              <TargetRow label="Talk seconds" metric={data.targets.dailyTalkSeconds} />
              <TargetRow label="Follow-ups" metric={data.targets.dailyFollowUps} />
              <TargetRow label="Daily visits" metric={data.targets.dailyVisits} />
              <TargetRow label="Monthly calls" metric={data.targets.monthlyCalls} />
              <TargetRow label="Monthly visits" metric={data.targets.monthlyVisits} />
              <TargetRow label="Bookings" metric={data.targets.monthlyBookings} />
              <TargetRow label="Revenue" metric={data.targets.monthlyRevenue} />
              <p className="pt-3 text-sm text-muted-foreground">
                {data.targets.mandatoryDailyAssessment === false
                  ? "Monday actuals are shown. Daily achievement is not required. "
                  : null}
                {data.targets.pendingDaily
                  ? `Daily change on ${data.targets.pendingDaily}. `
                  : null}
                {data.targets.pendingMonthly
                  ? `Monthly change on ${data.targets.pendingMonthly}. `
                  : null}
                Booking achievement is unavailable until owner history exists. Revenue uses
                collected closure share.
                {canSeeTeam ? (
                  <>
                    {" "}
                    <Link className="underline" href="/settings/agent-targets">
                      Edit monthly targets
                    </Link>
                  </>
                ) : null}
              </p>
              {data.truncated ? (
                <p className="pt-2 text-sm text-muted-foreground">
                  Team results are limited to the first 200 people in scope.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Recent activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.activity.length === 0 ? (
                  <p className="text-muted-foreground">No recent lead activity.</p>
                ) : (
                  data.activity.map((item) => (
                    <div key={item.id}>
                      <Link className="underline" href={`/leads/${item.leadId}`}>
                        {item.name}
                      </Link>
                      <span className="text-muted-foreground">
                        {" "}
                        · {item.type} · {when(item.at)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Notifications</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.notifications.length === 0 ? (
                  <p className="text-muted-foreground">No internal notifications.</p>
                ) : (
                  data.notifications.map((item) => (
                    <p key={item.id}>
                      {item.type} · {when(item.at)}
                      {item.read ? "" : " · unread"}
                    </p>
                  ))
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Escalations</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.escalations.length === 0 ? (
                  <p className="text-muted-foreground">No open escalation alerts.</p>
                ) : (
                  data.escalations.map((item) => (
                    <div key={item.leadId}>
                      <Link className="underline" href={`/leads/${item.leadId}`}>
                        {item.name}
                      </Link>
                      <span className="text-muted-foreground"> · {when(item.escalatedAt)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {scope === "team" ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Team</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {data.team.length === 0 ? (
                  <p className="text-muted-foreground">No executives in this reporting line.</p>
                ) : (
                  data.team.map((member) => (
                    <div
                      key={member.userId}
                      className="flex justify-between gap-3 border-b py-2 last:border-0"
                    >
                      <span>{member.name}</span>
                      <span className="text-muted-foreground">
                        {member.unattended} unattended · {member.overdueFollowUps} overdue
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
