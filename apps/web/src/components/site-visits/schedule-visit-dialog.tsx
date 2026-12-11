"use client";

import {
  AddToCalendarDropdown,
  siteVisitToCalendarEvent,
} from "@/components/site-visits/add-to-calendar-dropdown";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLead, useLeads } from "@/hooks/use-leads";
import { useProjects } from "@/hooks/use-projects";
import { useSession } from "@/hooks/use-session";
import {
  type CreateSiteVisitInput,
  type SiteVisit,
  formatVisitTime,
  useCreateSiteVisit,
} from "@/hooks/use-site-visits";
import { siteVisitCustomerUrlFromToken } from "@/lib/site-visit-customer-url";
import { openCustomerSiteVisitWhatsApp } from "@/lib/site-visit-whatsapp-actions";
import { toast } from "@/lib/toast";
import { getIstDateKey } from "@propninja/types/ist";
import { visitTimeSlots } from "@propninja/types/site-visit-tracking";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { useEffect, useMemo, useState } from "react";

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

type ScheduleVisitDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultLeadId?: string;
  defaultAgentId?: string;
};

export function ScheduleVisitDialog({
  open,
  onOpenChange,
  defaultLeadId,
}: ScheduleVisitDialogProps) {
  const { session } = useSession();
  const isManager = session?.role === "admin" || session?.role === "manager";
  const createVisit = useCreateSiteVisit();
  const { data: leadsData } = useLeads({ pageSize: "100" }, { enabled: open && !defaultLeadId });
  const { data: projects } = useProjects({ availability: true });

  const [leadId, setLeadId] = useState(defaultLeadId ?? "");
  const [projectId, setProjectId] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [visitDate, setVisitDate] = useState(() => getIstDateKey());
  const [visitTime, setVisitTime] = useState("10:00");
  const [leadSearch, setLeadSearch] = useState("");
  const [confirmedVisit, setConfirmedVisit] = useState<SiteVisit | null>(null);
  const selectedLead = useLead(leadId);

  useEffect(() => {
    if (!open) {
      setConfirmedVisit(null);
      return;
    }
    setLeadId(defaultLeadId ?? "");
    setProjectId("");
    setProjectSearch("");
    setVisitDate(getIstDateKey());
    setVisitTime("10:00");
    setLeadSearch("");
  }, [open, defaultLeadId]);

  function handleClose() {
    setConfirmedVisit(null);
    onOpenChange(false);
  }

  const filteredLeads = useMemo(() => {
    const items = leadsData?.items ?? [];
    const q = leadSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((lead) => {
      const name = `${lead.firstName} ${lead.lastName}`.toLowerCase();
      return name.includes(q) || (lead.phone ?? "").includes(q);
    });
  }, [leadsData?.items, leadSearch]);

  const filteredProjects = useMemo(() => {
    const items = projects ?? [];
    const q = projectSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((project) => {
      const label = `${project.builderName ?? ""} ${project.name}`.toLowerCase();
      return label.includes(q);
    });
  }, [projects, projectSearch]);

  async function handleSubmit() {
    if (!leadId) {
      toast.error("Select the customer.");
      return;
    }
    if (!projectId) {
      toast.error("Select a project.");
      return;
    }
    const payload: CreateSiteVisitInput = {
      leadId,
      projectId,
      visitDate,
      visitTime,
    };
    const assignedTo = selectedLead.data?.assignedUser?.id;
    if (isManager && assignedTo) payload.agentId = assignedTo;

    try {
      const created = await createVisit.mutateAsync(payload);
      setConfirmedVisit(created);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not schedule the visit.");
    }
  }

  const calendarEvent = confirmedVisit ? siteVisitToCalendarEvent(confirmedVisit) : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : handleClose())}>
      <DialogContent className="max-w-lg">
        {confirmedVisit && calendarEvent ? (
          <>
            <DialogHeader>
              <DialogTitle>Visit scheduled</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {calendarEvent.leadName} · {confirmedVisit.visitDate} ·{" "}
                {formatVisitTime(confirmedVisit.visitTime)} · {confirmedVisit.duration} min
              </p>
              <p className="text-sm">
                {confirmedVisit.propertyLabel ??
                  confirmedVisit.propertyAddress ??
                  calendarEvent.projectName ??
                  "Property TBD"}
              </p>
              <AddToCalendarDropdown event={calendarEvent} className="w-full" />
              {confirmedVisit.publicToken ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  onClick={async () => {
                    const url = siteVisitCustomerUrlFromToken(confirmedVisit.publicToken);
                    try {
                      await navigator.clipboard.writeText(url);
                      toast.success("Customer link copied — send via WhatsApp, SMS, or email.");
                    } catch {
                      toast.error("Could not copy link.");
                    }
                  }}
                >
                  Copy customer booking link
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  if (!confirmedVisit) return;
                  if (!openCustomerSiteVisitWhatsApp(confirmedVisit)) {
                    toast.error("Customer has no phone number or WhatsApp could not be opened.");
                  }
                }}
              >
                Message customer on WhatsApp
              </Button>
            </div>
            <DialogFooter>
              <Button onClick={handleClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Schedule Site Visit</DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              {!defaultLeadId ? (
                <div className="space-y-2">
                  <Label htmlFor="visit-customer-search">Customer</Label>
                  <Input
                    id="visit-customer-search"
                    value={leadSearch}
                    onChange={(e) => setLeadSearch(e.target.value)}
                    placeholder="Search customer"
                  />
                  <select
                    id="visit-customer"
                    className={selectClass}
                    value={leadId}
                    onChange={(e) => setLeadId(e.target.value)}
                  >
                    <option value="">Select customer</option>
                    {filteredLeads.map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.firstName} {lead.lastName}
                        {lead.leadCode ? ` · ${lead.leadCode}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div className="space-y-2">
                <Label htmlFor="visit-project">Project</Label>
                <Input
                  id="visit-project-search"
                  aria-label="Search projects"
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder="Search projects"
                />
                <select
                  id="visit-project"
                  className={selectClass}
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  <option value="">Select project</option>
                  {filteredProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.builderName?.trim()
                        ? `${project.builderName} · ${project.name}`
                        : project.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="visit-date">Visit Date</Label>
                  <Input
                    id="visit-date"
                    type="date"
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="visit-time">Visit Time</Label>
                  <select
                    id="visit-time"
                    className={selectClass}
                    value={visitTime}
                    onChange={(e) => setVisitTime(e.target.value)}
                  >
                    {visitTimeSlots().map((slot) => (
                      <option key={slot} value={slot}>
                        {slot} IST
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                onClick={() => void handleSubmit()}
                disabled={!leadId || !projectId || createVisit.isPending}
              >
                {createVisit.isPending ? "Scheduling…" : "Schedule Site Visit"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
