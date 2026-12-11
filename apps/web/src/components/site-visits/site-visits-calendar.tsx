"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { ManagerVisitBoard } from "@/components/site-visits/manager-visit-board";
import { ScheduleVisitDialog } from "@/components/site-visits/schedule-visit-dialog";
import { VisitDetailSlideOver } from "@/components/site-visits/visit-detail-slide-over";
import { useProjects } from "@/hooks/use-projects";
import { useSession } from "@/hooks/use-session";
import {
  type SiteVisit,
  type SiteVisitStatus,
  formatVisitTime,
  useSiteVisitSummary,
  useSiteVisitsCalendar,
  useUpdateSiteVisit,
  useVisitOperations,
  visitStatusColor,
} from "@/hooks/use-site-visits";
import { useUsers } from "@/hooks/use-users";
import { toast } from "@/lib/toast";
import { getIstDateKey, parseVisitStartIst } from "@propninja/types/ist";
import { Button } from "@propninja/ui/button";
import { cn } from "@propninja/ui/lib/utils";
import { endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from "date-fns";
import { enIN } from "date-fns/locale/en-IN";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { type ComponentType, useMemo, useState } from "react";
import { Calendar, type CalendarProps, type View, dateFnsLocalizer } from "react-big-calendar";
import withDragAndDrop from "react-big-calendar/lib/addons/dragAndDrop";
import "react-big-calendar/lib/addons/dragAndDrop/styles.css";
import "react-big-calendar/lib/css/react-big-calendar.css";

const locales = { "en-IN": enIN };
const localizer = dateFnsLocalizer({
  format,
  startOfWeek: () => startOfWeek(new Date(), { weekStartsOn: 1 }),
  getDay: (date: Date) => date.getDay(),
  locales,
});

type CalendarEvent = {
  id: string;
  title: string;
  start: Date;
  end: Date;
  resource: SiteVisit;
};

const DragDropCalendar = withDragAndDrop(Calendar) as ComponentType<
  CalendarProps<CalendarEvent> & {
    resizable?: boolean;
    onEventDrop?: (args: { event: CalendarEvent; start: Date; end: Date }) => void;
    onEventResize?: (args: { event: CalendarEvent; start: Date; end: Date }) => void;
    draggableAccessor?: (event: CalendarEvent) => boolean;
  }
>;

function visitToEvent(visit: SiteVisit): CalendarEvent {
  const dateKey = visit.visitDate.slice(0, 10);
  const start = parseVisitStartIst(dateKey, visit.visitTime);
  const end = new Date(start.getTime() + visit.duration * 60_000);
  const leadName = visit.lead ? `${visit.lead.firstName} ${visit.lead.lastName}` : "Visit";
  return {
    id: visit.id,
    title: leadName.trim() || "Visit",
    start,
    end,
    resource: visit,
  };
}

type StatusTab =
  | "all"
  | SiteVisitStatus
  | "today"
  | "upcoming"
  | "missed"
  | "pending"
  | "confirmed"
  | "weekend";

const SUMMARY_TABS: Array<{ id: StatusTab; label: string }> = [
  { id: "pending", label: "Awaiting confirmation" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "confirmed", label: "Confirmed" },
  { id: "rescheduled", label: "Rescheduled" },
  { id: "cancelled", label: "Cancelled" },
  { id: "no_show", label: "Missed" },
  { id: "weekend", label: "Weekend" },
];

type SiteVisitsCalendarProps = {
  agentId?: string;
  initialDate?: Date;
};

export function SiteVisitsCalendar({ agentId, initialDate }: SiteVisitsCalendarProps) {
  const { session } = useSession();
  const canManage = session?.role === "admin" || session?.role === "manager";
  const [currentDate, setCurrentDate] = useState(initialDate ?? new Date());
  const [view, setView] = useState<View>("month");
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [projectId, setProjectId] = useState("");
  const [executiveId, setExecutiveId] = useState(agentId ?? "");
  const [selectedVisit, setSelectedVisit] = useState<SiteVisit | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);

  const rangeStart =
    view === "month"
      ? format(startOfMonth(currentDate), "yyyy-MM-dd")
      : format(startOfWeek(currentDate, { weekStartsOn: 1 }), "yyyy-MM-dd");
  const rangeEnd =
    view === "month"
      ? format(endOfMonth(currentDate), "yyyy-MM-dd")
      : format(endOfWeek(currentDate, { weekStartsOn: 1 }), "yyyy-MM-dd");

  const projects = useProjects({ availability: true });
  const users = useUsers(undefined, { enabled: canManage });
  const calendarQuery = useSiteVisitsCalendar(rangeStart, rangeEnd, executiveId || undefined, {
    projectId: projectId || undefined,
    status:
      statusTab === "all" ||
      statusTab === "today" ||
      statusTab === "upcoming" ||
      statusTab === "missed" ||
      statusTab === "pending" ||
      statusTab === "confirmed" ||
      statusTab === "weekend"
        ? undefined
        : statusTab,
  });
  const summaryQuery = useSiteVisitSummary(executiveId || undefined);
  const operations = useVisitOperations({
    dateFrom: rangeStart,
    dateTo: rangeEnd,
    agentId: executiveId || undefined,
    projectId: projectId || undefined,
  });
  const updateVisit = useUpdateSiteVisit();

  const events = useMemo(() => {
    const visits = Object.values(calendarQuery.data?.dates ?? {}).flat();
    const todayKey = getIstDateKey();
    return visits
      .filter((visit) => {
        if (statusTab === "all") return true;
        if (statusTab === "today") return visit.visitDate.slice(0, 10) === todayKey;
        if (statusTab === "upcoming")
          return (
            (visit.status === "scheduled" || visit.status === "reminder_sent") &&
            visit.visitDate.slice(0, 10) >= todayKey
          );
        if (statusTab === "pending") {
          return (
            !visit.confirmedByClient &&
            (visit.status === "scheduled" || visit.status === "reminder_sent")
          );
        }
        if (statusTab === "confirmed") {
          return (
            Boolean(visit.confirmedByClient) &&
            (visit.status === "scheduled" || visit.status === "reminder_sent")
          );
        }
        if (statusTab === "weekend") {
          const [year, month, day] = visit.visitDate.slice(0, 10).split("-").map(Number);
          const weekday = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1)).getUTCDay();
          return weekday === 0 || weekday === 6;
        }
        if (statusTab === "missed") return visit.status === "no_show";
        return visit.status === statusTab;
      })
      .map(visitToEvent);
  }, [calendarQuery.data?.dates, statusTab]);

  const showCalendarError = calendarQuery.isError && !calendarQuery.isLoading;

  async function handleRescheduleDrop(event: CalendarEvent, start: Date, end: Date) {
    if (event.resource.status !== "scheduled") {
      toast.error("Only scheduled visits can be rescheduled by drag-and-drop.");
      return;
    }
    const duration = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60_000));
    try {
      await updateVisit.mutateAsync({
        id: event.resource.id,
        payload: {
          visitDate: format(start, "yyyy-MM-dd"),
          visitTime: format(start, "HH:mm"),
          duration,
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not reschedule visit");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Site visits"
        description="Schedule and track property visits. Drag a scheduled visit to reschedule it."
        actions={
          <>
            {session?.role === "admin" ? (
              <Button variant="outline" asChild>
                <Link href="/site-visits/reports">Reports</Link>
              </Button>
            ) : null}
            <Button onClick={() => setScheduleOpen(true)}>Schedule Site Visit</Button>
          </>
        }
      />

      {canManage ? <ManagerVisitBoard /> : null}

      <PagePanel
        title="Filters"
        description="Project, executive, and visit status for this calendar."
      >
        <label className="flex items-center gap-2 text-sm">
          Project
          <select
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
          >
            <option value="">All projects</option>
            {(projects.data ?? []).map((project) => (
              <option key={project.id} value={project.id}>
                {project.builderName?.trim()
                  ? `${project.builderName} · ${project.name}`
                  : project.name}
              </option>
            ))}
          </select>
        </label>
        {canManage ? (
          <label className="flex items-center gap-2 text-sm">
            Executive
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              value={executiveId}
              onChange={(event) => setExecutiveId(event.target.value)}
            >
              <option value="">All permitted</option>
              {(users.data ?? []).map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setStatusTab("all")}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              statusTab === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:text-foreground",
            )}
          >
            All
          </button>
          {SUMMARY_TABS.map((tab) => {
            const count =
              tab.id === "pending"
                ? summaryQuery.data?.pendingConfirmation
                : tab.id === "confirmed"
                  ? summaryQuery.data?.confirmed
                  : tab.id === "rescheduled"
                    ? summaryQuery.data?.rescheduled
                    : tab.id === "weekend"
                      ? summaryQuery.data?.upcomingWeekend
                      : tab.id === "today"
                        ? summaryQuery.data?.today
                        : tab.id === "upcoming"
                          ? summaryQuery.data?.upcoming
                          : tab.id === "completed"
                            ? summaryQuery.data?.completed
                            : tab.id === "cancelled"
                              ? summaryQuery.data?.cancelled
                              : tab.id === "no_show"
                                ? summaryQuery.data?.missed
                                : undefined;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusTab(tab.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  statusTab === tab.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
                {count !== undefined ? ` (${count})` : ""}
              </button>
            );
          })}
        </div>
      </PagePanel>

      {operations.data ? (
        <PagePanel
          title="This view"
          description="Counts for the dates, project, and executive currently selected. Booking conversion is not calculated."
        >
          <p>
            This view counts {operations.data.total} visits. {operations.data.completed} completed (
            {operations.data.completionRate == null
              ? "—"
              : `${Math.round(operations.data.completionRate * 100)}%`}
            ), {operations.data.cancelled} cancelled (
            {operations.data.cancellationRate == null
              ? "—"
              : `${Math.round(operations.data.cancellationRate * 100)}%`}
            ), {operations.data.noShow} no-show, {operations.data.rescheduled} rescheduled.{" "}
            {operations.data.repeatCustomerLeads} customers have more than one visit.{" "}
            {operations.data.denominator}. Booking conversion is not calculated.
          </p>
          <p>
            Completed by executive:{" "}
            {operations.data.completedByAgent.length === 0
              ? "none"
              : operations.data.completedByAgent
                  .map((row) => {
                    const name = users.data?.find((person) => person.id === row.id)?.name;
                    return `${name ?? "Executive"} ${row.visits}`;
                  })
                  .join(", ")}
            . Completed by project:{" "}
            {operations.data.completedByProject.length === 0
              ? "none"
              : operations.data.completedByProject
                  .map((row) => {
                    const project = projects.data?.find((item) => item.id === row.id);
                    const name = project?.builderName?.trim()
                      ? `${project.builderName} · ${project.name}`
                      : (project?.name ?? "No project");
                    return `${name} ${row.visits}`;
                  })
                  .join(", ")}
            .
          </p>
          {canManage ? (
            <p>
              <Link className="underline" href="/settings/agent-targets">
                Daily and monthly visit achievement
              </Link>{" "}
              uses each employee&apos;s configured target. Only completed visits count.
            </p>
          ) : null}
        </PagePanel>
      ) : null}

      <div className="flex flex-wrap gap-3 text-xs">
        {(
          [
            ["scheduled", "Scheduled"],
            ["completed", "Completed"],
            ["cancelled", "Cancelled"],
            ["no_show", "No show"],
          ] as const
        ).map(([status, label]) => (
          <span key={status} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: visitStatusColor(status) }}
            />
            {label}
          </span>
        ))}
      </div>

      <PagePanel
        title="Calendar"
        description="Month, week, or day. The list is the day you are viewing. Drag a scheduled visit to move it."
      >
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-h-[640px] [&_.rbc-event]:text-white [&_.rbc-event]:text-xs">
            {calendarQuery.isLoading ? (
              <p className="p-6 text-sm text-muted-foreground">Loading calendar…</p>
            ) : showCalendarError ? (
              <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
                <AlertCircle className="h-8 w-8 text-destructive" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  Could not load site visits for this period.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void calendarQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              <DragDropCalendar
                localizer={localizer}
                culture="en-IN"
                events={events}
                view={view}
                onView={setView}
                date={currentDate}
                onNavigate={setCurrentDate}
                views={["month", "week", "day"]}
                dayPropGetter={(date: Date) => {
                  const day = date.getDay();
                  if (day === 0 || day === 6)
                    return { className: "bg-amber-50 dark:bg-amber-950/40" };
                  if (day === 1) return { className: "bg-slate-50 dark:bg-slate-900/50" };
                  return {};
                }}
                popup
                resizable
                style={{ height: 600 }}
                onSelectEvent={(event: CalendarEvent) => setSelectedVisit(event.resource)}
                onSelectSlot={(slot: { start: Date }) => setCurrentDate(slot.start)}
                selectable
                onEventDrop={({
                  event,
                  start,
                  end,
                }: { event: CalendarEvent; start: Date; end: Date }) =>
                  void handleRescheduleDrop(event, start, end)
                }
                onEventResize={({
                  event,
                  start,
                  end,
                }: { event: CalendarEvent; start: Date; end: Date }) =>
                  void handleRescheduleDrop(event, start, end)
                }
                draggableAccessor={(event: CalendarEvent) => event.resource.status === "scheduled"}
                eventPropGetter={(event: CalendarEvent) => ({
                  style: {
                    backgroundColor: visitStatusColor(event.resource.status),
                    border: "none",
                  },
                })}
                tooltipAccessor={(event: CalendarEvent) =>
                  `${event.title} · ${formatVisitTime(event.resource.visitTime)} · ${event.resource.propertyLabel ?? "Property"}`
                }
              />
            )}
          </div>
          <aside aria-label="Selected day" className="space-y-2">
            <h3 className="text-sm font-semibold">{format(currentDate, "d MMM yyyy")}</h3>
            {events.filter(
              (event) => format(event.start, "yyyy-MM-dd") === format(currentDate, "yyyy-MM-dd"),
            ).length === 0 ? (
              <p className="text-sm text-muted-foreground">No visits on this day.</p>
            ) : (
              events
                .filter(
                  (event) =>
                    format(event.start, "yyyy-MM-dd") === format(currentDate, "yyyy-MM-dd"),
                )
                .map((event) => (
                  <button
                    key={event.resource.id}
                    type="button"
                    className="block w-full rounded-lg border border-border px-3 py-2 text-left text-sm"
                    onClick={() => setSelectedVisit(event.resource)}
                  >
                    <span className="font-medium">{event.title}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {formatVisitTime(event.resource.visitTime)} · {event.resource.status}
                    </span>
                  </button>
                ))
            )}
          </aside>
        </div>
      </PagePanel>

      <VisitDetailSlideOver
        visit={selectedVisit}
        open={Boolean(selectedVisit)}
        onOpenChange={(open) => {
          if (!open) setSelectedVisit(null);
        }}
      />

      <ScheduleVisitDialog open={scheduleOpen} onOpenChange={setScheduleOpen} />
    </div>
  );
}
