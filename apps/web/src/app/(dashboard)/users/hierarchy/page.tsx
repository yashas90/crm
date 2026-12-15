"use client";

import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { usePermissions } from "@/hooks/use-permissions";
import { apiGet, apiPost } from "@/lib/apiClient";
import { getErrorMessage } from "@/lib/errors";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

type HierarchyEmployee = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  reportingToId: string | null;
  reportingToName: string | null;
};

type HierarchyManager = HierarchyEmployee & { teamSize: number };

type HierarchyState = {
  mode: "legacy_single_manager" | "explicit";
  legacyManagerId: string | null;
  managers: HierarchyManager[];
  employees: HierarchyEmployee[];
  unassignedCount: number;
  audit: {
    id: string;
    action: string;
    entityName: string | null;
    actorName: string;
    createdAt: string;
    metadata: Record<string, unknown>;
  }[];
};

export default function OrganizationHierarchyPage() {
  const { ready, isAdmin } = usePermissions();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive" | "unassigned">("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [managerId, setManagerId] = useState("");

  const hierarchy = useQuery({
    queryKey: ["users", "hierarchy"],
    enabled: ready && isAdmin,
    queryFn: () => apiGet<HierarchyState>("/api/users/hierarchy"),
  });

  const assign = useMutation({
    mutationFn: (body: { userIds: string[]; reportingToId: string | null }) =>
      apiPost("/api/users/hierarchy/assignments", body),
    onSuccess: () => {
      toast.success("Reporting line updated");
      setSelected([]);
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const activate = useMutation({
    mutationFn: () => apiPost("/api/users/hierarchy/activate", { confirm: true }),
    onSuccess: () => {
      toast.success("Permanent hierarchy is active");
      void queryClient.invalidateQueries({ queryKey: ["users", "hierarchy"] });
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const data = hierarchy.data;
  const activeManagers = (data?.managers ?? []).filter((manager) => manager.isActive);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.employees ?? []).filter((employee) => {
      if (status === "active" && !employee.isActive) return false;
      if (status === "inactive" && employee.isActive) return false;
      if (status === "unassigned" && employee.reportingToId) return false;
      if (!term) return true;
      return (
        employee.name.toLowerCase().includes(term) || employee.email.toLowerCase().includes(term)
      );
    });
  }, [data?.employees, search, status]);

  if (!ready) return null;
  if (!isAdmin) {
    return (
      <AccessDeniedEmptyState description="Only an admin can manage reporting relationships." />
    );
  }

  function submit(reportingToId: string | null, userIds = selected) {
    if (userIds.length === 0) {
      toast.error("Select at least one employee");
      return;
    }
    assign.mutate({ userIds, reportingToId });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization"
        description="Managers report to admin. Each employee has one manager. This screen does not move leads, calls, visits, or incentive records."
      />

      {data?.mode === "legacy_single_manager" ? (
        <PagePanel className="space-y-3 p-4">
          <p className="text-sm">
            The current organization still uses the temporary single-manager view. Assign employees
            here first. Saving the first assignment does not hide the remaining employees from the
            original manager. Activate the permanent hierarchy when the teams are ready. After that,
            each manager sees only the people assigned to them, and employees without a manager stay
            visible to admin.
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={activate.isPending}
            onClick={() => {
              const confirmed = window.confirm(
                "Activate the permanent hierarchy? Managers will then see only their assigned employees. Unassigned employees stay with admin.",
              );
              if (confirmed) activate.mutate();
            }}
          >
            Activate permanent hierarchy
          </Button>
        </PagePanel>
      ) : (
        <PagePanel className="p-4 text-sm">
          Permanent hierarchy is active. Managers see only their assigned employees.
        </PagePanel>
      )}

      <PagePanel className="space-y-3 p-4">
        <h2 className="text-sm font-medium">Managers</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Reports to</th>
                <th className="py-2 font-medium">Team size</th>
              </tr>
            </thead>
            <tbody>
              {(data?.managers ?? []).map((manager) => (
                <tr key={manager.id} className="border-b">
                  <td className="py-2 pr-3">{manager.name}</td>
                  <td className="py-2 pr-3">{manager.isActive ? "Active" : "Inactive"}</td>
                  <td className="py-2 pr-3">{manager.reportingToName ?? "Not set"}</td>
                  <td className="py-2">{manager.teamSize}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-muted-foreground">
          {data?.unassignedCount ?? 0} employees have no manager.
        </p>
      </PagePanel>

      <PagePanel className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search employees"
            className="h-9 rounded-md border bg-background px-3 text-sm"
          />
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as typeof status)}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="unassigned">No manager</option>
          </select>
          <select
            value={managerId}
            onChange={(event) => setManagerId(event.target.value)}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">Choose a manager</option>
            {activeManagers.map((manager) => (
              <option key={manager.id} value={manager.id}>
                {manager.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            disabled={assign.isPending || !managerId}
            onClick={() => submit(managerId)}
          >
            Assign selected
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={assign.isPending}
            onClick={() => submit(null)}
          >
            Clear manager
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-2 pr-3 font-medium">
                  <input
                    type="checkbox"
                    checked={rows.length > 0 && selected.length === rows.length}
                    onChange={(event) =>
                      setSelected(event.target.checked ? rows.map((row) => row.id) : [])
                    }
                    aria-label="Select all employees"
                  />
                </th>
                <th className="py-2 pr-3 font-medium">Employee</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Manager</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((employee) => (
                <tr key={employee.id} className="border-b">
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(employee.id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked
                            ? [...current, employee.id]
                            : current.filter((id) => id !== employee.id),
                        )
                      }
                      aria-label={`Select ${employee.name}`}
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <div>{employee.name}</div>
                    <div className="text-xs text-muted-foreground">{employee.email}</div>
                  </td>
                  <td className="py-2 pr-3">{employee.isActive ? "Active" : "Inactive"}</td>
                  <td className="py-2">
                    <select
                      value={employee.reportingToId ?? ""}
                      onChange={(event) =>
                        submit(event.target.value ? event.target.value : null, [employee.id])
                      }
                      className="h-8 rounded-md border bg-background px-2 text-sm"
                    >
                      <option value="">No manager</option>
                      {activeManagers.map((manager) => (
                        <option key={manager.id} value={manager.id}>
                          {manager.name}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {hierarchy.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        {hierarchy.isError ? (
          <p className="text-sm text-destructive">{getErrorMessage(hierarchy.error)}</p>
        ) : null}
      </PagePanel>

      <PagePanel className="space-y-2 p-4">
        <h2 className="text-sm font-medium">Reporting history</h2>
        <ul className="space-y-2 text-sm">
          {(data?.audit ?? []).map((entry) => (
            <li key={entry.id}>
              <span className="text-muted-foreground">
                {new Date(entry.createdAt).toLocaleString()} · {entry.actorName} ·{" "}
              </span>
              {entry.action === "REPORTING_HIERARCHY_ACTIVATED"
                ? "Activated the permanent hierarchy"
                : `Updated ${entry.entityName ?? "an employee"}`}
            </li>
          ))}
          {(data?.audit ?? []).length === 0 ? (
            <li className="text-muted-foreground">No reporting changes have been saved yet.</li>
          ) : null}
        </ul>
      </PagePanel>
    </div>
  );
}
