"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/hooks/use-session";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@propninja/ui/card";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

type Rule = {
  id: string;
  name: string;
  strategy: string;
  isActive: boolean;
  conditions: { sources?: string[]; cities?: string[]; zones?: string[] };
  assigneeIds: string[];
  priority: number;
};

type AgentUser = { id: string; name: string; role: string };
type AssignmentMode = "admin" | "round_robin" | "specific_employee";
type AssignmentPolicy = { mode: AssignmentMode; employeeId: string | null };
type WorkloadRow = { userId: string; name: string; role: string; openLeads: number };

const BLANK: Omit<Rule, "id"> = {
  name: "",
  strategy: "round_robin",
  isActive: true,
  conditions: {},
  assigneeIds: [],
  priority: 0,
};

export default function AssignmentRulesPage() {
  const { isAdmin, session } = useSession();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<(Partial<Rule> & { id?: string }) | null>(null);
  const [mode, setMode] = useState<AssignmentMode>("admin");
  const [employeeId, setEmployeeId] = useState("");

  const policy = useQuery({
    queryKey: ["assignment-policy"],
    queryFn: () => apiGet<AssignmentPolicy>("/api/assignment-rules/policy"),
  });
  const workload = useQuery({
    queryKey: ["assignment-workload"],
    queryFn: () => apiGet<WorkloadRow[]>("/api/assignment-rules/workload"),
  });

  const rules = useQuery({
    queryKey: ["assignment-rules"],
    queryFn: () => apiGet<Rule[]>("/api/assignment-rules"),
  });

  const users = useQuery({
    queryKey: ["users", "agents"],
    queryFn: () => apiGet<{ items: AgentUser[] }>("/api/users?pageSize=100&status=active"),
    select: (d) => d.items.filter((u) => u.role === "agent" || u.role === "manager"),
  });

  const save = useMutation({
    mutationFn: (rule: Partial<Rule> & { id?: string }) =>
      rule.id
        ? apiPatch(`/api/assignment-rules/${rule.id}`, rule)
        : apiPost("/api/assignment-rules", rule),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assignment-rules"] });
      setEditing(null);
      toast.success("Rule saved");
    },
    onError: (err) => toast.error(getErrorMessage(err, "Failed to save rule")),
  });

  const savePolicy = useMutation({
    mutationFn: (next: AssignmentPolicy) =>
      apiPut<AssignmentPolicy>("/api/assignment-rules/policy", next),
    onSuccess: (saved) => {
      qc.setQueryData(["assignment-policy"], saved);
      toast.success("Assignment mode saved. It applies to new enquiries immediately.");
    },
    onError: (err) => toast.error(getErrorMessage(err, "Failed to save assignment mode")),
  });

  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/assignment-rules/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assignment-rules"] });
      toast.success("Rule deleted");
    },
    onError: (err) => toast.error(getErrorMessage(err, "Failed to delete rule")),
  });

  useEffect(() => {
    if (!policy.data) return;
    setMode(policy.data.mode);
    setEmployeeId(policy.data.employeeId ?? "");
  }, [policy.data]);

  if (!isAdmin && session?.role !== "manager") {
    return <p className="text-muted-foreground">Access denied.</p>;
  }

  const agentList = users.data ?? [];
  const agentMap = new Map(agentList.map((u) => [u.id, u.name]));

  function toggleAssignee(id: string) {
    if (!editing) return;
    const ids = editing.assigneeIds ?? [];
    setEditing({
      ...editing,
      assigneeIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignment Rules"
        description="New unowned inbound enquiries go to PropNinja Admin. Switch the mode here to use round robin or one sales executive. The change applies immediately."
        actions={
          isAdmin ? (
            <Button onClick={() => setEditing({ ...BLANK })}>
              <Plus className="mr-2 h-4 w-4" /> New rule
            </Button>
          ) : null
        }
      />

      <PagePanel title="Assignment mode">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Admin Assignment is the default. Round robin uses the active rules below and can be
            turned on here without a deployment. A Meta form uses this mode unless that form has its
            own setting.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ["admin", "Admin Assignment"],
                ["round_robin", "Round Robin"],
                ["specific_employee", "Specific Employee"],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary"
              >
                <input
                  type="radio"
                  name="assignment-mode"
                  checked={mode === value}
                  disabled={!isAdmin}
                  onChange={() => setMode(value)}
                />
                {label}
              </label>
            ))}
          </div>
          {mode === "specific_employee" ? (
            <div className="space-y-1">
              <Label>Sales executive</Label>
              <select
                className="flex h-10 w-full max-w-md rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={employeeId}
                disabled={!isAdmin}
                onChange={(event) => setEmployeeId(event.target.value)}
              >
                <option value="">Select an employee</option>
                {agentList.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {isAdmin ? (
            <Button
              onClick={() =>
                savePolicy.mutate({
                  mode,
                  employeeId: mode === "specific_employee" ? employeeId || null : null,
                })
              }
              disabled={
                savePolicy.isPending || (mode === "specific_employee" && employeeId.length === 0)
              }
            >
              {savePolicy.isPending ? "Saving…" : "Save assignment mode"}
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only an admin can change assignment settings.
            </p>
          )}
        </div>
      </PagePanel>

      <PagePanel title="Employee workload">
        <div className="space-y-2">
          {workload.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading workload…</p>
          ) : (workload.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No active employees.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {(workload.data ?? []).map((row) => (
                <li
                  key={row.userId}
                  className="flex items-center justify-between px-3 py-2 text-sm"
                >
                  <span>
                    {row.name}{" "}
                    <span className="text-xs capitalize text-muted-foreground">({row.role})</span>
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {row.openLeads} open lead{row.openLeads === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PagePanel>

      {isAdmin && editing && (
        <PagePanel title={editing.id ? "Edit Rule" : "New Rule"}>
          <Card className="border-primary">
            <CardHeader>
              <CardTitle className="text-base">{editing.id ? "Edit Rule" : "New Rule"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <Label>Rule name</Label>
                  <Input
                    value={editing.name ?? ""}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. Bangalore Round-robin"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Strategy</Label>
                  <select
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    value={editing.strategy ?? "round_robin"}
                    onChange={(e) => setEditing({ ...editing, strategy: e.target.value })}
                  >
                    <option value="round_robin">Round Robin</option>
                    <option value="by_source">By Source</option>
                    <option value="by_area">By Area</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label>Priority (lower = higher priority)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={editing.priority ?? 0}
                    onChange={(e) => setEditing({ ...editing, priority: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Filter by cities (comma-separated)</Label>
                  <Input
                    placeholder="Bangalore, Mumbai…"
                    value={(editing.conditions?.cities ?? []).join(", ")}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        conditions: {
                          ...editing.conditions,
                          cities: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Filter by sources (comma-separated)</Label>
                  <Input
                    placeholder="facebook, google…"
                    value={(editing.conditions?.sources ?? []).join(", ")}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        conditions: {
                          ...editing.conditions,
                          sources: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-2 pt-6">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={editing.isActive ?? true}
                    onChange={(e) => setEditing({ ...editing, isActive: e.target.checked })}
                  />
                  <Label htmlFor="isActive">Active</Label>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Assignees (agents who will receive leads)</Label>
                <div className="flex flex-wrap gap-2">
                  {agentList.map((agent) => {
                    const selected = (editing.assigneeIds ?? []).includes(agent.id);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => toggleAssignee(agent.id)}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background hover:bg-muted"
                        }`}
                      >
                        {agent.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={() => save.mutate(editing)}
                  disabled={save.isPending || !editing.name || !editing.assigneeIds?.length}
                >
                  {save.isPending ? "Saving…" : "Save rule"}
                </Button>
                <Button variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </div>
            </CardContent>
          </Card>
        </PagePanel>
      )}

      <PagePanel title="Rules">
        <div className="space-y-3">
          {rules.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading rules…</p>
          ) : (rules.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No assignment rules yet. Create one above.
            </p>
          ) : (
            (rules.data ?? []).map((rule) => (
              <Card key={rule.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CardTitle className="text-sm">{rule.name}</CardTitle>
                      <Badge variant={rule.isActive ? "default" : "secondary"}>
                        {rule.isActive ? "Active" : "Inactive"}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {rule.strategy.replace(/_/g, " ")}
                      </Badge>
                    </div>
                    {isAdmin ? (
                      <div className="flex gap-1">
                        <Button size="icon" variant="ghost" onClick={() => setEditing({ ...rule })}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="text-destructive"
                          onClick={() => del.mutate(rule.id)}
                          disabled={del.isPending}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <CardDescription className="text-xs">
                    Priority {rule.priority} · Assignees:{" "}
                    {rule.assigneeIds
                      .map((id) => agentMap.get(id))
                      .filter(Boolean)
                      .join(", ") || "—"}
                    {rule.conditions.cities?.length
                      ? ` · Cities: ${rule.conditions.cities.join(", ")}`
                      : ""}
                    {rule.conditions.sources?.length
                      ? ` · Sources: ${rule.conditions.sources.join(", ")}`
                      : ""}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))
          )}
        </div>
      </PagePanel>
    </div>
  );
}
