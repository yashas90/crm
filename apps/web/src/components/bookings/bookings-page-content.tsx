"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import {
  useBookings,
  useSalesBookingActions,
  useSalesBookingReport,
  useSalesBookings,
} from "@/hooks/use-bookings";
import { useLeads } from "@/hooks/use-leads";
import { usePermissions } from "@/hooks/use-permissions";
import { useProjects } from "@/hooks/use-projects";
import { formatINR } from "@propninja/types/money";
import { Button } from "@propninja/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@propninja/ui/card";
import { Input } from "@propninja/ui/input";
import { useEffect, useMemo, useState } from "react";

function monthKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  return `${year}-${month}`;
}

function money(value: number | null) {
  return value == null ? "—" : formatINR(value);
}

export function BookingsPageContent() {
  const { isAdmin, isManager, ready } = usePermissions();
  const [scope, setScope] = useState<"mine" | "team" | "all">("mine");
  useEffect(() => {
    if (!ready) return;
    setScope(isAdmin ? "all" : isManager ? "team" : "mine");
  }, [ready, isAdmin, isManager]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [month, setMonth] = useState(monthKey());
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [form, setForm] = useState({
    leadId: "",
    projectId: "",
    unitReference: "",
    configuration: "",
    bookingDate: new Date().toISOString().slice(0, 10),
    saleValueRs: "",
    bookingAmountRs: "",
    remarks: "",
  });

  const bookings = useSalesBookings({
    page,
    pageSize: 20,
    scope,
    search: search.trim() || undefined,
    status: status || undefined,
  });
  const report = useSalesBookingReport(month, scope);
  const actions = useSalesBookingActions();
  const leads = useLeads({ page: "1", pageSize: "20", search: "" });
  const projects = useProjects({ availability: true });
  const pdfs = useBookings({ page: 1, pageSize: 5 });
  const selectedRow = useMemo(
    () => bookings.data?.items.find((item) => item.id === selected) ?? null,
    [bookings.data?.items, selected],
  );

  const scopes = [
    { id: "mine" as const, label: "My bookings" },
    ...(isManager ? [{ id: "team" as const, label: "Team bookings" }] : []),
    ...(isAdmin ? [{ id: "all" as const, label: "All bookings" }] : []),
  ];

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PageHeader
        title="Bookings"
        description="Confirmed sales use the lead assignee at booking time. Property sale value is not company revenue."
        actions={
          <Input
            className="w-full md:w-40"
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          />
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Confirmed</CardTitle>
          </CardHeader>
          <CardContent>
            {report.data?.attribution === "unavailable"
              ? "Historical attribution unavailable"
              : (report.data?.confirmed ?? "—")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cancelled</CardTitle>
          </CardHeader>
          <CardContent>
            {report.data?.attribution === "unavailable" ? "—" : (report.data?.cancelled ?? "—")}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Property sale value</CardTitle>
          </CardHeader>
          <CardContent className="break-all">
            {report.data?.attribution === "unavailable"
              ? "—"
              : (report.data?.propertySaleValueRs ?? "0")}
          </CardContent>
        </Card>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <PagePanel title="Filters">
            <div className="flex flex-col gap-2 md:flex-row">
              {scopes.map((item) => (
                <Button
                  key={item.id}
                  variant={scope === item.id ? "default" : "outline"}
                  onClick={() => {
                    setScope(item.id);
                    setPage(1);
                  }}
                >
                  {item.label}
                </Button>
              ))}
              <Input
                className="md:max-w-xs"
                placeholder="Search customer, project, unit, owner"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="booked">Booked</option>
                <option value="sold">Sold</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </PagePanel>

          <PagePanel title="Bookings">
            <Card>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="p-3">Customer</th>
                      <th className="p-3">Developer / project</th>
                      <th className="p-3">Unit</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Sale value</th>
                      <th className="p-3">Owner</th>
                      <th className="p-3">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(bookings.data?.items ?? []).map((item) => (
                      <tr key={item.id} className="border-b">
                        <td className="p-3">{item.customerName ?? "Lead"}</td>
                        <td className="p-3">
                          {item.developerName ? `${item.developerName} · ` : ""}
                          {item.projectName}
                        </td>
                        <td className="p-3">
                          {item.unitReference ?? "—"}
                          {item.configuration ? ` · ${item.configuration}` : ""}
                        </td>
                        <td className="p-3">{item.bookingDate}</td>
                        <td className="p-3">{money(item.saleValueRs)}</td>
                        <td className="p-3">{item.salesOwnerName}</td>
                        <td className="p-3">
                          {item.status}{" "}
                          <Button variant="outline" onClick={() => setSelected(item.id)}>
                            Details
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {bookings.data?.items.length === 0 ? (
                  <p className="p-4 text-sm text-muted-foreground">No bookings in this view.</p>
                ) : null}
              </CardContent>
            </Card>

            <div className="flex items-center justify-between">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} · {bookings.data?.total ?? 0} bookings
              </span>
              <Button
                variant="outline"
                disabled={page * 20 >= (bookings.data?.total ?? 0)}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </div>
          </PagePanel>
        </div>
        <aside className="space-y-4 xl:sticky xl:top-20">
          <Card>
            <CardHeader>
              <CardTitle>Create booking</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={form.leadId}
                onChange={(event) => setForm({ ...form, leadId: event.target.value })}
              >
                <option value="">Linked lead</option>
                {(leads.data?.items ?? []).map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.firstName} {lead.lastName}
                    {lead.assignedUser?.name ? ` · ${lead.assignedUser.name}` : " · unassigned"}
                  </option>
                ))}
              </select>
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={form.projectId}
                onChange={(event) => setForm({ ...form, projectId: event.target.value })}
              >
                <option value="">Developer and project</option>
                {(projects.data ?? []).map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.builderName ? `${project.builderName} · ` : ""}
                    {project.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder="Unit reference, optional"
                value={form.unitReference}
                onChange={(event) => setForm({ ...form, unitReference: event.target.value })}
              />
              <Input
                placeholder="Configuration, optional"
                value={form.configuration}
                onChange={(event) => setForm({ ...form, configuration: event.target.value })}
              />
              <Input
                type="date"
                value={form.bookingDate}
                onChange={(event) => setForm({ ...form, bookingDate: event.target.value })}
              />
              <Input
                inputMode="numeric"
                placeholder="Property sale value"
                value={form.saleValueRs}
                onChange={(event) => setForm({ ...form, saleValueRs: event.target.value })}
              />
              <Input
                inputMode="numeric"
                placeholder="Booking amount, optional"
                value={form.bookingAmountRs}
                onChange={(event) => setForm({ ...form, bookingAmountRs: event.target.value })}
              />
              <Input
                placeholder="Remarks"
                value={form.remarks}
                onChange={(event) => setForm({ ...form, remarks: event.target.value })}
              />
              <Button
                className="md:col-span-2"
                disabled={actions.create.isPending}
                onClick={() => {
                  const saleValueRs = Number(form.saleValueRs);
                  if (!form.leadId || !form.projectId || !Number.isSafeInteger(saleValueRs)) return;
                  actions.create.mutate({
                    leadId: form.leadId,
                    projectId: form.projectId,
                    unitReference: form.unitReference || null,
                    configuration: form.configuration || null,
                    bookingDate: form.bookingDate,
                    saleValueRs,
                    bookingAmountRs: form.bookingAmountRs ? Number(form.bookingAmountRs) : null,
                    remarks: form.remarks || null,
                    submissionKey: crypto.randomUUID(),
                  });
                }}
              >
                Save booking
              </Button>
              {actions.create.isError ? (
                <p className="text-sm text-destructive md:col-span-2">
                  {(actions.create.error as Error).message}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {selectedRow ? (
            <Card>
              <CardHeader>
                <CardTitle>Booking details</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  {selectedRow.customerName} · {selectedRow.projectName} · {selectedRow.bookingDate}
                </p>
                <p>Sales owner: {selectedRow.salesOwnerName}</p>
                <p>Booking amount: {money(selectedRow.bookingAmountRs)}</p>
                <p>Remarks: {selectedRow.remarks ?? "—"}</p>
                <p>Cancellation: {selectedRow.cancellationReason ?? "—"}</p>
                {selectedRow.status !== "cancelled" ? (
                  <div className="flex flex-col gap-2 md:flex-row">
                    {selectedRow.status === "booked" ? (
                      <Button
                        onClick={() =>
                          actions.progress.mutate({ id: selectedRow.id, status: "sold" })
                        }
                      >
                        Mark sold
                      </Button>
                    ) : null}
                    <Input
                      placeholder="Cancellation reason"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                    <Button
                      variant="outline"
                      onClick={() =>
                        actions.progress.mutate({
                          id: selectedRow.id,
                          status: "cancelled",
                          reason,
                        })
                      }
                    >
                      Cancel booking
                    </Button>
                  </div>
                ) : null}
                {actions.progress.isError ? (
                  <p className="text-destructive">{(actions.progress.error as Error).message}</p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Inventory booking PDFs</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {pdfs.isError
                ? "Booking PDFs stay available from the booked unit."
                : `${pdfs.data?.total ?? pdfs.data?.items.length ?? 0} inventory PDF${
                    (pdfs.data?.total ?? 0) === 1 ? "" : "s"
                  } on file. The PDF preparer is not the sales owner.`}
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
