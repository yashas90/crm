"use client";

import { LeadSharedDocumentsPanel } from "@/components/documents/lead-shared-documents-panel";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { InlineEstimatedValue } from "@/components/leads/inline-estimated-value";
import { LeadActivityTimeline } from "@/components/leads/lead-activity-timeline";
import { LeadAdInfoPanel } from "@/components/leads/lead-ad-info-panel";
import { ProjectChip, StatusChip, TemperatureChip } from "@/components/leads/lead-chips";
import { LeadDeleteDialog } from "@/components/leads/lead-delete-dialog";
import { LeadEditForm } from "@/components/leads/lead-edit-form";
import { LeadEmailPanel } from "@/components/leads/lead-email-panel";
import { LeadEngagementSummary } from "@/components/leads/lead-engagement-summary";
import { LeadFollowUpPanel } from "@/components/leads/lead-follow-up-panel";
import { LeadLinkedUnitPanel } from "@/components/leads/lead-linked-unit-panel";
import { LeadOwnershipHistory } from "@/components/leads/lead-ownership-history";
import { LeadScoreBadge, LeadScoreBreakdownTooltip } from "@/components/leads/lead-score-badge";
import { LeadShamanthBackfillButton } from "@/components/leads/lead-shamanth-backfill-button";
import { LeadTagsEditor } from "@/components/leads/lead-tags-editor";
import { LeadWhatsAppPanel } from "@/components/leads/lead-whatsapp-panel";
import { LogCallDialog } from "@/components/leads/log-call-dialog";
import { SendSmsDialog } from "@/components/leads/send-sms-dialog";
import { SendWhatsAppTemplateDialog } from "@/components/leads/send-whatsapp-template-dialog";
import { ComplianceChip, TcfConsentPanel } from "@/components/leads/tcf-consent-panel";
import { WhatsAppMessagePickerDialog } from "@/components/leads/whatsapp-message-picker-dialog";
import { LeadSiteVisitsPanel } from "@/components/site-visits/lead-site-visits-panel";
import { LeadSlaBadge, LeadSlaPanel } from "@/components/sla/lead-sla-badge";
import { TasksPanel } from "@/components/tasks/tasks-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLeadScore } from "@/hooks/use-lead-scoring";
import { useAddLeadNote, useCalls, useLead, useLeadAssignments } from "@/hooks/use-leads";
import { useLeadLinkedUnit, useMessageTemplates } from "@/hooks/use-message-templates";
import { usePermissions } from "@/hooks/use-permissions";
import { useSession } from "@/hooks/use-session";
import { useTcfConsent } from "@/hooks/use-tcf";
import { useUsers } from "@/hooks/use-users";
import { apiPost } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { formatLeadSourceDisplay } from "@/lib/lead-sources";
import { formatDaysAgo, formatRelativeTime, isOverdue } from "@/lib/relative-time";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@propninja/ui/card";
import { Label } from "@propninja/ui/label";
import { cn } from "@propninja/ui/lib/utils";
import {
  CalendarClock,
  Copy,
  Mail,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Trash2,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

const LeadCallsChart = dynamic(
  () => import("@/components/leads/lead-calls-chart").then((mod) => mod.LeadCallsChart),
  {
    ssr: false,
    loading: () => <p className="text-sm text-muted-foreground">Loading chart...</p>,
  },
);

function copyText(text: string, label: string) {
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    void navigator.clipboard.writeText(text);
    toast.success(`${label} copied`);
  }
}

function avatarInitials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export default function LeadDetailPage() {
  const { id } = useParams<{ id: string }>();
  const leadId = id ?? "";
  const { data: lead, isLoading, isError, refetch: refetchLead } = useLead(leadId);
  const { data: assignmentsData, isLoading: assignmentsLoading } = useLeadAssignments(leadId);
  const { data: callsData, refetch: refetchCalls } = useCalls({
    lead_id: leadId,
    page: "1",
    pageSize: "50",
  });
  const { data: tcfData, isLoading: tcfLoading } = useTcfConsent(leadId);
  const { session } = useSession();
  const { ready, canDeleteLead, canAssignLead, isAdmin } = usePermissions();
  const isAgent = session?.role === "agent";
  const { data: users } = useUsers(isAgent ? "admin" : undefined, {
    enabled: Boolean(canAssignLead),
  });
  const addNote = useAddLeadNote(leadId);
  const [noteText, setNoteText] = useState("");
  const [showEdit, setShowEdit] = useState(false);
  const [showAssign, setShowAssign] = useState(false);
  const [assignUserId, setAssignUserId] = useState("");
  const [assignWithHistory, setAssignWithHistory] = useState(true);
  const [applyNewStatus, setApplyNewStatus] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [showLogCall, setShowLogCall] = useState(false);
  const [showWhatsAppSend, setShowWhatsAppSend] = useState(false);
  const [showSmsSend, setShowSmsSend] = useState(false);
  const [whatsappPickerPhone, setWhatsappPickerPhone] = useState<string | null>(null);
  const messageTemplates = useMessageTemplates({ enabled: Boolean(whatsappPickerPhone) });
  const { data: linkedUnit, isLoading: linkedUnitLoading } = useLeadLinkedUnit(leadId);
  const leadScore = useLeadScore(leadId, { enabled: Boolean(leadId) });

  const callConsent = tcfData?.consents.call?.consented ?? null;
  const smsConsent = tcfData?.consents.sms?.consented ?? null;

  if (isLoading) {
    return <p className="text-muted-foreground">Loading lead...</p>;
  }

  if (isError || !lead) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">Lead not found.</p>
        <Button variant="outline" asChild>
          <Link href="/leads">Back to leads</Link>
        </Button>
      </div>
    );
  }

  const reportedCalls = lead.leadSummary?.totalCalls ?? callsData?.total;
  const hasCallActivity = (lead.activities ?? []).some((item) => /call/i.test(item.type));
  const customerTimeline = hasCallActivity
    ? lead.activities
    : [
        ...lead.activities,
        ...(callsData?.items ?? []).map((call) => ({
          id: `call-${call.id}`,
          type: "call",
          createdAt: call.startedAt,
          userName: call.userName ?? null,
          metadata: {
            status: call.status,
            disposition: call.disposition,
            notes: call.notes,
          },
        })),
      ];

  function saveNote() {
    const text = noteText.trim();
    if (!text || addNote.isPending) return;
    addNote.mutate(text, {
      onSuccess: () => {
        setNoteText("");
      },
    });
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6">
      <PageHeader
        eyebrow={lead.leadCode}
        title={`${lead.firstName} ${lead.lastName}`}
        description={`Customer workspace. Created ${formatDaysAgo(lead.createdAt)}. Last contacted ${formatRelativeTime(lead.lastContactedAt)}.`}
        actions={
          <>
            <Button variant="outline" size="sm" asChild>
              <Link href="/leads">← Back to leads</Link>
            </Button>
            {ready && isAdmin ? (
              <LeadShamanthBackfillButton
                leadId={leadId}
                firstName={lead.firstName}
                lastName={lead.lastName}
                phone={lead.phone}
                totalCalls={reportedCalls ?? 0}
                onApplied={() => {
                  void refetchLead();
                  void refetchCalls();
                }}
              />
            ) : null}
            {canAssignLead ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setShowAssign((v) => {
                    const next = !v;
                    if (next) {
                      setAssignWithHistory(true);
                      setApplyNewStatus(false);
                      setAssignUserId("");
                    }
                    return next;
                  });
                }}
              >
                {isAgent ? "Return to admin" : "Assign"}
              </Button>
            ) : null}
            <Button variant="outline" size="sm" onClick={() => setShowEdit((v) => !v)}>
              Edit
            </Button>
            {ready && canDeleteLead ? (
              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="More actions"
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
                {menuOpen ? (
                  <div className="absolute right-0 z-10 mt-1 min-w-[160px] rounded-xl border border-border bg-card py-1 shadow-lg">
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-sm font-bold text-[#C02020] hover:bg-muted"
                      onClick={() => {
                        setMenuOpen(false);
                        setShowDelete(true);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete lead
                    </button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </>
        }
      />

      <PagePanel
        title="Customer summary"
        description="Identity, source, and the numbers already stored on this lead."
      >
        <div>
          <div className="h-1.5 w-full bg-gradient-to-r from-[#204060] to-[#2d5a8a]" />
          <div className="flex flex-col gap-6 p-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#204060] to-[#2d5a8a] text-lg font-bold text-white shadow-md">
                {avatarInitials(`${lead.firstName} ${lead.lastName}`)}
              </div>
              <div className="space-y-3">
                <p className="font-mono text-sm font-bold tracking-wide text-primary">
                  {lead.leadCode}
                </p>
                <p className="text-2xl font-bold tracking-tight text-foreground md:text-3xl">
                  {lead.firstName} {lead.lastName}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusChip status={lead.leadStatus} />
                  <TemperatureChip temperature={lead.temperature} />
                  {typeof lead.score === "number" ? (
                    <LeadScoreBreakdownTooltip
                      factors={leadScore.data?.factors ?? []}
                      score={leadScore.data?.score ?? lead.score}
                    >
                      <LeadScoreBadge score={leadScore.data?.score ?? lead.score} showPoints />
                    </LeadScoreBreakdownTooltip>
                  ) : null}
                  {lead.projectName ? <ProjectChip name={lead.projectName} /> : null}
                  <LeadSlaBadge lead={lead} />
                  <ComplianceChip callConsent={callConsent} />
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                  <span>Created {formatDaysAgo(lead.createdAt)}</span>
                  <span>•</span>
                  <span>Last contacted {formatRelativeTime(lead.lastContactedAt)}</span>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1.5">
                    Owner:
                    {lead.assignedUser ? (
                      <>
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#204060] to-[#2d5a8a] text-[10px] font-bold text-white shadow-sm">
                          {avatarInitials(lead.assignedUser.name)}
                        </span>
                        {lead.assignedUser.name}
                      </>
                    ) : (
                      <span className="text-foreground/80">Unassigned</span>
                    )}
                  </span>
                </p>
                <LeadEngagementSummary
                  leadId={leadId}
                  ownerName={lead.assignedUser?.name ?? null}
                  createdAt={lead.createdAt}
                  followUpCount={lead.followUpCount}
                  activities={lead.activities ?? []}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 lg:justify-end">
              {typeof reportedCalls === "number" ? (
                <div className="min-w-[120px] rounded-xl border border-border bg-background px-4 py-3">
                  <p className="text-2xl font-bold text-foreground">{reportedCalls}</p>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Total calls
                  </p>
                </div>
              ) : null}
              <div className="min-w-[140px] rounded-xl border border-slate-200/80 bg-slate-50 px-4 py-3 dark:border-white/10 dark:bg-white/5">
                <p className="text-lg font-bold text-slate-900 dark:text-white">
                  {lead.estimatedValue ? (
                    <>₹{Number(lead.estimatedValue).toLocaleString("en-IN")}</>
                  ) : (
                    <span className="text-slate-400">Not set</span>
                  )}
                </p>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Estimated value
                </p>
              </div>
              <div
                className={cn(
                  "min-w-[160px] rounded-xl border px-4 py-3",
                  lead.nextFollowupAt && isOverdue(lead.nextFollowupAt)
                    ? "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10"
                    : "border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-white/5",
                )}
              >
                <div
                  className={cn(
                    "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide",
                    lead.nextFollowupAt && isOverdue(lead.nextFollowupAt)
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-slate-400",
                  )}
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Next follow-up
                </div>
                <p
                  className={cn(
                    "mt-1 text-sm font-bold",
                    lead.nextFollowupAt && isOverdue(lead.nextFollowupAt)
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-slate-900 dark:text-white",
                  )}
                >
                  {lead.nextFollowupAt
                    ? new Date(lead.nextFollowupAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })
                    : "Not scheduled"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </PagePanel>

      {showEdit ? (
        <Card className="rounded-xl ">
          <CardHeader>
            <CardTitle className="text-base">Edit lead</CardTitle>
          </CardHeader>
          <CardContent>
            <LeadEditForm key={lead.id} lead={lead} onSuccess={() => setShowEdit(false)} />
          </CardContent>
        </Card>
      ) : null}

      {showAssign ? (
        <Card className="rounded-xl ">
          <CardHeader>
            <CardTitle className="text-base">
              {isAgent ? "Return lead to admin" : "Assign lead"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="assignee">{isAgent ? "Admin" : "Agent"}</Label>
            <select
              id="assignee"
              className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
              value={assignUserId}
              onChange={(e) => setAssignUserId(e.target.value)}
            >
              <option value="">{isAgent ? "Select admin" : "Select agent"}</option>
              {users?.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {!isAgent && user.role ? ` (${user.role})` : ""}
                </option>
              ))}
            </select>

            {!isAgent ? (
              <fieldset className="space-y-2 rounded-xl border border-input p-3">
                <legend className="text-sm font-medium text-foreground/90">
                  Assignment preferences
                </legend>
                <p className="text-xs text-muted-foreground">
                  “… and new status” moves Pending, Dropped, and Not Interested leads to{" "}
                  <strong>New</strong> for the assigned agent.
                </p>

                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="radio"
                    className="mt-1 h-4 w-4 border-input"
                    checked={assignWithHistory && !applyNewStatus}
                    onChange={() => {
                      setAssignWithHistory(true);
                      setApplyNewStatus(false);
                    }}
                  />
                  <span className="font-medium">With history</span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="radio"
                    className="mt-1 h-4 w-4 border-input"
                    checked={!assignWithHistory && !applyNewStatus}
                    onChange={() => {
                      setAssignWithHistory(false);
                      setApplyNewStatus(false);
                    }}
                  />
                  <span className="font-medium">Without history</span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="radio"
                    className="mt-1 h-4 w-4 border-input"
                    checked={!assignWithHistory && applyNewStatus}
                    onChange={() => {
                      setAssignWithHistory(false);
                      setApplyNewStatus(true);
                    }}
                  />
                  <span className="font-medium">Without history and new status</span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 text-sm">
                  <input
                    type="radio"
                    className="mt-1 h-4 w-4 border-input"
                    checked={assignWithHistory && applyNewStatus}
                    onChange={() => {
                      setAssignWithHistory(true);
                      setApplyNewStatus(true);
                    }}
                  />
                  <span className="font-medium">With history and new status</span>
                </label>
              </fieldset>
            ) : null}

            <Button
              size="sm"
              disabled={!assignUserId}
              onClick={() => {
                void apiPost(`/api/leads/${lead.id}/assign`, {
                  user_id: assignUserId,
                  assignWithHistory,
                  applyNewStatus,
                }).then(
                  () => {
                    toast.success(isAgent ? "Lead returned to admin" : "Lead assigned");
                    setShowAssign(false);
                    void refetchLead();
                  },
                  (err) => toast.error(getErrorMessage(err, "Assign failed")),
                );
              }}
            >
              {isAgent ? "Return to admin" : "Save assignment"}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <Card className="sticky top-20 z-10 rounded-xl">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Do next</CardTitle>
              <div className="flex flex-wrap gap-2">
                {lead.phone ? (
                  <Button size="sm" asChild>
                    <a href={`tel:${lead.phone}`}>Call</a>
                  </Button>
                ) : null}
                {lead.phone ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setWhatsappPickerPhone(lead.phone!)}
                  >
                    WhatsApp
                  </Button>
                ) : null}
                <Button size="sm" variant="outline" asChild>
                  <a href="#follow-up">Follow-up</a>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href="#site-visits">Site visit</a>
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a href="#notes">Note</a>
                </Button>
                {lead.phone ? (
                  <Button size="sm" variant="outline" onClick={() => setShowLogCall(true)}>
                    Log a call
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {lead.phone ? (
                <ContactRow
                  icon={Phone}
                  label="Primary phone"
                  value={lead.phone}
                  onCopy={() => copyText(lead.phone!, "Phone")}
                  onWhatsApp={() => setWhatsappPickerPhone(lead.phone!)}
                />
              ) : null}
              {lead.secondaryPhone ? (
                <ContactRow
                  icon={Phone}
                  label="Secondary phone"
                  value={lead.secondaryPhone}
                  onCopy={() => copyText(lead.secondaryPhone!, "Secondary phone")}
                  onWhatsApp={() => setWhatsappPickerPhone(lead.secondaryPhone!)}
                />
              ) : null}
              {lead.email ? (
                <ContactRow
                  icon={Mail}
                  label="Email"
                  value={lead.email}
                  onCopy={() => copyText(lead.email!, "Email")}
                />
              ) : null}
              {lead.city || lead.state ? (
                <div className="flex items-center gap-2 rounded-xl bg-muted/30 px-3 py-2 text-sm">
                  <MapPin className="h-4 w-4 shrink-0 text-primary" />
                  <span>{[lead.city, lead.state].filter(Boolean).join(", ")}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <div id="follow-up" className="scroll-mt-24">
            <LeadFollowUpPanel
              leadId={leadId}
              customerName={`${lead.firstName} ${lead.lastName ?? ""}`.trim()}
              leadStatus={lead.leadStatus}
              lastContactedAt={lead.lastContactedAt}
              nextFollowupAt={lead.nextFollowupAt ?? null}
              followUpCount={lead.followUpCount}
            />
          </div>

          <Card
            id="notes"
            className="rounded-xl  transition-all duration-200 hover:shadow-md scroll-mt-24"
          >
            <CardHeader>
              <CardTitle className="text-base">Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <textarea
                id="lead-note"
                aria-required="true"
                aria-invalid={addNote.isError}
                className="min-h-[120px] w-full rounded-xl border border-input bg-background px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Add an internal note..."
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                A note is required before it can be saved.
              </p>
              {addNote.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  The note was not saved. Try again.
                </p>
              ) : null}
              <Button size="sm" onClick={saveNote} disabled={addNote.isPending || !noteText.trim()}>
                {addNote.isPending ? "Saving..." : "Save note"}
              </Button>
              {lead.notes ? (
                <div className="rounded-xl bg-muted/30 p-3 text-sm text-muted-foreground">
                  {lead.notes}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <PagePanel
            title="Activity timeline"
            description="Calls, notes, follow-ups, visits, and status changes in one record."
          >
            <LeadActivityTimeline activities={customerTimeline} />
          </PagePanel>

          <div>
            <PagePanel
              title="Messages and records"
              description="Tasks, documents, email, SMS, WhatsApp, and compliance."
            >
              <Tabs defaultValue="compliance">
                <TabsList>
                  <TabsTrigger value="tasks">Tasks</TabsTrigger>
                  <TabsTrigger value="documents">Documents</TabsTrigger>
                  <TabsTrigger value="email">Email</TabsTrigger>
                  <TabsTrigger value="sms">SMS</TabsTrigger>
                  <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
                  <TabsTrigger value="activity">Activity chart</TabsTrigger>
                  <TabsTrigger value="compliance">Compliance</TabsTrigger>
                </TabsList>
                <TabsContent value="tasks" className="pt-4">
                  <TasksPanel leadId={leadId} assignedTo={lead.assignedUser?.id} />
                </TabsContent>
                <TabsContent value="documents" className="pt-4">
                  <LeadSharedDocumentsPanel
                    leadId={leadId}
                    leadName={`${lead.firstName} ${lead.lastName}`}
                    leadPhone={lead.phone}
                  />
                </TabsContent>
                <TabsContent value="email" className="pt-4">
                  <LeadEmailPanel leadId={leadId} leadEmail={lead.email} />
                </TabsContent>
                <TabsContent value="sms" className="space-y-4 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">
                      {smsConsent
                        ? "SMS consent granted — outbound messages are allowed."
                        : "SMS consent required before sending messages."}
                    </p>
                    <Button size="sm" onClick={() => setShowSmsSend(true)} disabled={!lead.phone}>
                      Send SMS
                    </Button>
                  </div>
                </TabsContent>
                <TabsContent value="whatsapp" className="space-y-4 pt-4">
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => setShowWhatsAppSend(true)}>
                      Send template
                    </Button>
                  </div>
                  <LeadWhatsAppPanel leadId={leadId} />
                </TabsContent>
                <TabsContent value="activity">
                  {callsData ? (
                    <LeadCallsChart calls={callsData.items} />
                  ) : (
                    <p className="text-sm text-muted-foreground">Loading chart...</p>
                  )}
                </TabsContent>
                <TabsContent value="compliance">
                  <TcfConsentPanel leadId={leadId} data={tcfData} isLoading={tcfLoading} />
                </TabsContent>
              </Tabs>
            </PagePanel>
          </div>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20">
          <PagePanel
            title="Status and assigned executive"
            description="Pipeline status and the executive who owns this customer."
          >
            <section
              aria-label="Customer overview"
              className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Current status
                </p>
                <div className="mt-1">
                  <StatusChip status={lead.leadStatus} />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Assigned executive
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {lead.assignedUser?.name ?? "Unassigned"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Source
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {formatLeadSourceDisplay(lead.leadSource)}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Project interest
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {lead.projectName ?? "No project selected"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Next action
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {lead.nextFollowupAt
                    ? new Date(lead.nextFollowupAt).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })
                    : "No follow-up scheduled"}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Location
                </p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  {[lead.city, lead.state].filter(Boolean).join(", ") || "Not recorded"}
                </p>
              </div>
            </section>
          </PagePanel>

          <LeadAdInfoPanel
            leadSource={lead.leadSource}
            tags={lead.tags}
            customFields={lead.customFields}
          />

          <LeadSlaPanel lead={lead} />

          <div id="site-visits" className="scroll-mt-24">
            <PagePanel
              title="Site visits"
              description="Visits scheduled or completed for this customer."
            >
              <LeadSiteVisitsPanel leadId={leadId} />
            </PagePanel>
          </div>

          <PagePanel
            title="Bookings"
            description="The unit linked to this customer, when one exists."
          >
            <LeadLinkedUnitPanel linkedUnit={linkedUnit} isLoading={linkedUnitLoading} />
          </PagePanel>

          <Card className="rounded-xl  transition-all duration-200 hover:shadow-md">
            <CardHeader>
              <CardTitle className="text-base">Ownership history</CardTitle>
            </CardHeader>
            <CardContent>
              <LeadOwnershipHistory
                assignments={assignmentsData?.items ?? []}
                isLoading={assignmentsLoading}
              />
            </CardContent>
          </Card>

          <Card className="rounded-xl  transition-all duration-200 hover:shadow-md">
            <CardHeader>
              <CardTitle className="text-base">Lead info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Source</span>
                <span className="font-medium">{formatLeadSourceDisplay(lead.leadSource)}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Estimated value</span>
                <div className="mt-1">
                  <InlineEstimatedValue lead={lead} />
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Tags</span>
                <div className="mt-1">
                  <LeadTagsEditor lead={lead} />
                </div>
              </div>
            </CardContent>
          </Card>
        </aside>
      </div>

      {ready && canDeleteLead ? (
        <LeadDeleteDialog
          leadId={lead.id}
          leadName={`${lead.firstName} ${lead.lastName}`}
          open={showDelete}
          onOpenChange={setShowDelete}
          redirectOnSuccess
        />
      ) : null}

      {showLogCall ? (
        <LogCallDialog
          lead={lead}
          open={showLogCall}
          onOpenChange={setShowLogCall}
          onLogged={() => {
            void refetchCalls();
            void refetchLead();
          }}
        />
      ) : null}

      <SendWhatsAppTemplateDialog
        lead={lead}
        open={showWhatsAppSend}
        onOpenChange={setShowWhatsAppSend}
      />

      <SendSmsDialog
        leadId={leadId}
        leadName={`${lead.firstName} ${lead.lastName}`.trim()}
        phone={lead.phone}
        smsConsent={smsConsent}
        open={showSmsSend}
        onOpenChange={setShowSmsSend}
      />

      {whatsappPickerPhone && lead ? (
        <WhatsAppMessagePickerDialog
          open={Boolean(whatsappPickerPhone)}
          phone={whatsappPickerPhone}
          leadName={`${lead.firstName} ${lead.lastName}`.trim()}
          agentName={session?.name ?? "PropNinja"}
          projectName={lead.projectName}
          linkedUnit={linkedUnit}
          templates={messageTemplates.data?.items ?? []}
          isLoading={messageTemplates.isLoading}
          onOpenChange={(open) => {
            if (!open) setWhatsappPickerPhone(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ContactRow({
  icon: Icon,
  label,
  value,
  onCopy,
  onWhatsApp,
}: {
  icon: typeof Phone;
  label?: string;
  value: string;
  onCopy: () => void;
  onWhatsApp?: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2 text-sm">
      <div className="min-w-0">
        {label ? <p className="text-xs text-muted-foreground">{label}</p> : null}
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate">{value}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {onWhatsApp ? (
          <button
            type="button"
            className="rounded-lg p-1.5 text-emerald-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
            title="Send via WhatsApp"
            onClick={onWhatsApp}
          >
            <MessageCircle className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={onCopy}
          title="Copy"
        >
          <Copy className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
