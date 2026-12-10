"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { apiGet, apiPut } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@propninja/ui/card";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

type Employee = { id: string; name: string; role: string };
type Revision = {
  id: string;
  scope: string;
  effectiveOn: string;
  supersededOn: string | null;
  targetCalls: number | null;
  targetSiteVisits: number | null;
  targetBookings: number | null;
  targetRevenue: string | null;
  dailyCallTarget: number | null;
  dailyTalkMinutes: number | null;
  dailyFollowUpTarget: number | null;
  dailySiteVisitTarget: number | null;
  createdAt: string;
};
type Current = {
  mandatoryDailyAssessment: boolean;
  nextDailyEffective: string;
  nextMonthlyEffective: string;
  pendingDaily: { id: string } | null;
  pendingMonthly: { id: string } | null;
  calls: number | null;
  siteVisits: number | null;
  bookings: number | null;
  revenue: number | null;
  dailyCalls: number | null;
  dailyTalk: number | null;
  dailyFollowUps: number | null;
  dailyVisits: number | null;
  metrics: {
    monthlyBookings: { state: string; target: number | null };
  };
};

const empty = {
  targetCalls: "",
  targetSiteVisits: "",
  targetBookings: "",
  targetRevenue: "",
  dailyCallTarget: "",
  dailyTalkMinutes: "",
  dailyFollowUpTarget: "",
  dailySiteVisitTarget: "",
};

function optionalNumber(value: string): number | null {
  if (value.trim() === "") return null;
  return Number(value);
}

export default function AgentTargetsPage() {
  const { session, isAdmin } = useSession();
  const qc = useQueryClient();
  const [userId, setUserId] = useState("");
  const [form, setForm] = useState(empty);
  const canEdit = isAdmin || session?.role === "manager";

  const employees = useQuery({
    queryKey: ["target-employees"],
    queryFn: () => apiGet<Employee[]>("/api/agent-targets/employees"),
    enabled: canEdit,
  });
  const selected = userId || employees.data?.[0]?.id || "";
  const current = useQuery({
    queryKey: ["target-current", selected],
    queryFn: () => apiGet<Current>(`/api/agent-targets/current?userId=${selected}`),
    enabled: Boolean(selected),
  });
  const history = useQuery({
    queryKey: ["target-history", selected],
    queryFn: () => apiGet<Revision[]>(`/api/agent-targets/revisions?userId=${selected}`),
    enabled: Boolean(selected) && canEdit,
  });
  const presets = useQuery({
    queryKey: ["target-presets"],
    queryFn: () =>
      apiGet<{
        daily: { callAttempts: number; talkMinutes: number; followUps: number; siteVisits: number };
        monthly: { siteVisits: number; bookings: number; revenue: string };
      }>("/api/agent-targets/presets"),
    enabled: canEdit,
  });

  const save = useMutation({
    mutationFn: (scope: "daily" | "monthly") =>
      apiPut("/api/agent-targets", {
        userId: selected,
        scope,
        baseRevisionId:
          scope === "daily"
            ? (current.data?.pendingDaily?.id ?? null)
            : (current.data?.pendingMonthly?.id ?? null),
        ...(scope === "daily"
          ? {
              dailyCallTarget: optionalNumber(form.dailyCallTarget),
              dailyTalkMinutes: optionalNumber(form.dailyTalkMinutes),
              dailyFollowUpTarget: optionalNumber(form.dailyFollowUpTarget),
              dailySiteVisitTarget: optionalNumber(form.dailySiteVisitTarget),
            }
          : {
              targetCalls: optionalNumber(form.targetCalls),
              targetSiteVisits: optionalNumber(form.targetSiteVisits),
              targetBookings: optionalNumber(form.targetBookings),
              targetRevenue: form.targetRevenue.trim() === "" ? null : form.targetRevenue,
            }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["target-current", selected] });
      qc.invalidateQueries({ queryKey: ["target-history", selected] });
      toast.success("Target saved for its next effective date");
    },
    onError: (error) => toast.error(getErrorMessage(error, "Could not save the target")),
  });

  if (!canEdit)
    return <p className="text-muted-foreground">You can view targets from the workspace.</p>;

  const view = current.data;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Individual targets"
        description="Daily changes start the next working day. Monthly changes start next month. Nothing is assigned until you save."
      />
      <PagePanel title="Employee">
        <Label htmlFor="employee">Employee</Label>
        <select
          id="employee"
          className="h-10 w-full rounded-md border bg-background px-3 md:max-w-md"
          value={selected}
          onChange={(event) => setUserId(event.target.value)}
        >
          {(employees.data ?? []).map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </PagePanel>
      <PagePanel title="Targets">
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Daily · effective {view?.nextDailyEffective ?? "—"}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <Field
                  label="Attempts"
                  value={form.dailyCallTarget}
                  onChange={(value) => setForm({ ...form, dailyCallTarget: value })}
                  current={view?.dailyCalls}
                />
                <Field
                  label="Talk minutes"
                  value={form.dailyTalkMinutes}
                  onChange={(value) => setForm({ ...form, dailyTalkMinutes: value })}
                  current={view?.dailyTalk}
                />
                <Field
                  label="Follow-ups"
                  value={form.dailyFollowUpTarget}
                  onChange={(value) => setForm({ ...form, dailyFollowUpTarget: value })}
                  current={view?.dailyFollowUps}
                />
                <Field
                  label="Visits"
                  value={form.dailySiteVisitTarget}
                  onChange={(value) => setForm({ ...form, dailySiteVisitTarget: value })}
                  current={view?.dailyVisits}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setForm({
                        ...form,
                        dailyCallTarget: String(presets.data?.daily.callAttempts ?? ""),
                        dailyTalkMinutes: String(presets.data?.daily.talkMinutes ?? ""),
                        dailyFollowUpTarget: String(presets.data?.daily.followUps ?? ""),
                        dailySiteVisitTarget: String(presets.data?.daily.siteVisits ?? ""),
                      })
                    }
                  >
                    Apply daily preset
                  </Button>
                  <Button
                    type="button"
                    onClick={() => save.mutate("daily")}
                    disabled={save.isPending}
                  >
                    Save daily
                  </Button>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Monthly · effective {view?.nextMonthlyEffective ?? "—"}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <Field
                  label="Calls"
                  value={form.targetCalls}
                  onChange={(value) => setForm({ ...form, targetCalls: value })}
                  current={view?.calls}
                />
                <Field
                  label="Visits"
                  value={form.targetSiteVisits}
                  onChange={(value) => setForm({ ...form, targetSiteVisits: value })}
                  current={view?.siteVisits}
                />
                <Field
                  label="Bookings"
                  value={form.targetBookings}
                  onChange={(value) => setForm({ ...form, targetBookings: value })}
                  current={view?.bookings}
                />
                <p className="text-sm text-muted-foreground">
                  Booking achievement: {view?.metrics.monthlyBookings.state ?? "unavailable"}
                </p>
                <Field
                  label="Revenue"
                  value={form.targetRevenue}
                  onChange={(value) => setForm({ ...form, targetRevenue: value })}
                  current={view?.revenue}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setForm({
                        ...form,
                        targetSiteVisits: String(presets.data?.monthly.siteVisits ?? ""),
                        targetBookings: String(presets.data?.monthly.bookings ?? ""),
                        targetRevenue: presets.data?.monthly.revenue ?? "",
                      })
                    }
                  >
                    Apply monthly preset
                  </Button>
                  <Button
                    type="button"
                    onClick={() => save.mutate("monthly")}
                    disabled={save.isPending}
                  >
                    Save monthly
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Revision history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {(history.data ?? []).map((row) => (
                <p key={row.id}>
                  {row.scope} from {row.effectiveOn}
                  {row.supersededOn ? ` until ${row.supersededOn}` : " open"} · saved{" "}
                  {row.createdAt}
                </p>
              ))}
              {(history.data ?? []).length === 0 ? (
                <p className="text-muted-foreground">No revisions yet.</p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </PagePanel>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  current,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  current: number | null | undefined;
}) {
  return (
    <div className="grid gap-1">
      <Label>
        {label} · current {current == null ? "not set" : current}
      </Label>
      <Input value={value} onChange={(event) => onChange(event.target.value)} inputMode="decimal" />
    </div>
  );
}
