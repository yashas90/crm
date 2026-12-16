"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useSalesBookings } from "@/hooks/use-bookings";
import { useLeads } from "@/hooks/use-leads";
import { useProjects } from "@/hooks/use-projects";
import { useSession } from "@/hooks/use-session";
import { type TcfDetail, useTcfMutations } from "@/hooks/use-transaction-closures";
import { useUsers } from "@/hooks/use-users";
import { getErrorMessage } from "@/lib/errors";
import {
  INVOICE_STATUSES,
  TCF_CHANNELS,
  TCF_CURRENCIES,
  TCF_FLAGS,
  TCF_SEGMENTS,
  type TcfForm,
  UNMATCHED_PRODUCT_VALUE,
  asTcfForm,
  closureSubmitErrors,
  emptyTcfForm,
  grossDeveloperCommission,
  resolveTcfProduct,
  tcfProductSelectValue,
} from "@/lib/tcf-form";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

function Field({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-1 text-sm ${wide ? "md:col-span-2" : ""}`}>
      <span className="text-slate-500">{label}</span>
      {children}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details
      open
      className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800"
    >
      <summary className="cursor-pointer bg-sky-700 px-4 py-2 text-sm font-semibold text-white">
        {title}
      </summary>
      <div className="grid gap-3 p-4 md:grid-cols-2">{children}</div>
    </details>
  );
}

const selectClass = "h-10 rounded-md border bg-transparent px-3 text-sm";

export function TcfEditor({ record }: { record?: TcfDetail }) {
  const router = useRouter();
  const { isAdmin, isManager } = useSession();
  const users = useUsers(undefined, { enabled: true });
  const projectsQuery = useProjects({ all: true });
  const projects = useMemo(
    () =>
      [...(projectsQuery.data ?? [])].sort((left, right) => left.name.localeCompare(right.name)),
    [projectsQuery.data],
  );
  const projectsReady = projectsQuery.isSuccess || projectsQuery.isError;
  const mutations = useTcfMutations();
  const leads = useLeads(
    { page: "1", pageSize: "25" },
    { enabled: !record || record.status === "draft" || record.status === "rejected" },
  );
  const bookings = useSalesBookings({
    page: 1,
    pageSize: 25,
    scope: isAdmin ? "all" : isManager ? "team" : "mine",
  });
  const submissionKey = useRef(record?.form.submissionKey || crypto.randomUUID());
  const dirty = useRef(false);
  const [form, setForm] = useState<TcfForm>(() =>
    record ? asTcfForm(record.form) : { ...emptyTcfForm(), submissionKey: submissionKey.current },
  );
  const [reason, setReason] = useState("");
  const [duplicateReason, setDuplicateReason] = useState("");
  const [collectionAmount, setCollectionAmount] = useState("");
  const [collectionDate, setCollectionDate] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const locked = record?.status === "pending_approval" || record?.status === "approved";
  const saving =
    mutations.create.isPending || mutations.update.isPending || mutations.submit.isPending;

  useEffect(() => {
    if (!record || dirty.current) return;
    setForm(asTcfForm(record.form));
    if (record.form.submissionKey) submissionKey.current = record.form.submissionKey;
  }, [record]);

  useEffect(() => {
    if (locked || !projectsQuery.isSuccess) return;
    setForm((current) => {
      const resolved = resolveTcfProduct(current, projects);
      if (
        resolved.productName === current.productName &&
        resolved.projectId === current.projectId
      ) {
        return current;
      }
      return { ...current, productName: resolved.productName, projectId: resolved.projectId };
    });
  }, [locked, projects, projectsQuery.isSuccess]);

  const shareTotal = form.shares.reduce((sum, share) => sum + Number(share.sharePercent || 0), 0);

  function edit(recipe: (current: TcfForm) => TcfForm) {
    dirty.current = true;
    setForm(recipe);
  }

  function patch(next: Partial<TcfForm>) {
    dirty.current = true;
    edit((current) => ({ ...current, ...next }));
  }

  function formPayload(): TcfForm {
    const withKey = { ...form, submissionKey: form.submissionKey || submissionKey.current };
    if (!projectsQuery.isSuccess) return withKey;
    return { ...withKey, ...resolveTcfProduct(withKey, projects) };
  }

  const productSelectValue = tcfProductSelectValue(form, projects, projectsReady);

  async function save(submitAfter: boolean) {
    const payload = formPayload();
    if (submitAfter) {
      const nextErrors = closureSubmitErrors(payload);
      if (nextErrors.length > 0) {
        setErrors(nextErrors);
        toast.error(nextErrors[0] ?? "Complete the required fields");
        return;
      }
    }
    setErrors([]);
    try {
      if (!record) {
        const created = await mutations.create.mutateAsync(payload);
        dirty.current = false;
        if (!submitAfter) {
          toast.success("Draft saved");
          router.push(`/tcf/${created.id}`);
          return;
        }
        try {
          await mutations.submit.mutateAsync(created.id);
          toast.success("Submitted for admin approval");
          router.push(`/tcf/${created.id}`);
        } catch (error) {
          setErrors([getErrorMessage(error)]);
          toast.error(getErrorMessage(error));
          router.push(`/tcf/${created.id}`);
        }
        return;
      }
      await mutations.update.mutateAsync({ id: record.id, form: payload });
      dirty.current = false;
      if (!submitAfter) {
        toast.success("TCF saved");
        return;
      }
      await mutations.submit.mutateAsync(record.id);
      toast.success("Submitted for admin approval");
    } catch (error) {
      const message = getErrorMessage(error);
      setErrors([message]);
      toast.error(message);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Transaction closure"
        title={record?.tcfCode ?? "New TCF"}
        description={`${record?.status.replaceAll("_", " ") ?? "Draft"}${record?.rejectionReason ? ` — ${record.rejectionReason}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={locked || saving}
              onClick={() => void save(false)}
            >
              Save
            </Button>
            {!record || record.status === "draft" || record.status === "rejected" ? (
              <Button type="button" disabled={locked || saving} onClick={() => void save(true)}>
                Save & submit
              </Button>
            ) : null}
          </div>
        }
      />

      <PagePanel title="Closure form">
        <div className="space-y-4">
          <Section title="Customer and property">
            {(
              [
                ["property", "Property *"],
                ["projectAreaNumber", "Project area number"],
                ["sizeSqm", "Size (SQM) *"],
                ["actualSize", "Actual size"],
                ["towerUnit", "Tower / unit *"],
                ["paymentPlan", "Payment plan"],
                ["parkings", "Parkings"],
                ["floorNo", "Floor number *"],
                ["bspPerSft", "BSP / SFT"],
                ["espPerSft", "ESP / SFT"],
                ["purpose", "Purpose of purchase *"],
                ["grossValue", "Gross monetary value"],
                ["totalConsideration", "Total consideration"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <Input
                  disabled={locked}
                  value={form.property[key]}
                  onChange={(event) =>
                    edit((current) => ({
                      ...current,
                      property: { ...current.property, [key]: event.target.value },
                    }))
                  }
                />
              </Field>
            ))}
            <div className="md:col-span-2 space-y-2">
              <p className="text-sm font-medium">Additional charges</p>
              {form.charges.map((charge, index) => (
                <div key={index} className="grid gap-2 md:grid-cols-5">
                  <Input
                    placeholder="Type"
                    disabled={locked}
                    value={charge.type}
                    onChange={(event) =>
                      edit((current) => {
                        const charges = [...current.charges];
                        charges[index] = { ...charge, type: event.target.value };
                        return { ...current, charges };
                      })
                    }
                  />
                  <Input
                    placeholder="Amount"
                    disabled={locked}
                    value={charge.amount}
                    onChange={(event) =>
                      edit((current) => {
                        const charges = [...current.charges];
                        charges[index] = { ...charge, amount: event.target.value };
                        return { ...current, charges };
                      })
                    }
                  />
                  <Input
                    placeholder="Unit"
                    disabled={locked}
                    value={charge.unit}
                    onChange={(event) =>
                      edit((current) => {
                        const charges = [...current.charges];
                        charges[index] = { ...charge, unit: event.target.value };
                        return { ...current, charges };
                      })
                    }
                  />
                  <Input
                    placeholder="Total"
                    disabled={locked}
                    value={charge.total}
                    onChange={(event) =>
                      edit((current) => {
                        const charges = [...current.charges];
                        charges[index] = { ...charge, total: event.target.value };
                        return { ...current, charges };
                      })
                    }
                  />
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={charge.included}
                      onChange={(event) =>
                        edit((current) => {
                          const charges = [...current.charges];
                          charges[index] = { ...charge, included: event.target.checked };
                          return { ...current, charges };
                        })
                      }
                    />
                    Included
                  </label>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() =>
                  patch({
                    charges: [
                      ...form.charges,
                      { type: "", amount: "", unit: "", included: false, total: "" },
                    ],
                  })
                }
              >
                Add charge
              </Button>
            </div>
            <Field label="Customer">
              <select
                className={selectClass}
                disabled={locked}
                value={form.client.crmLeadId}
                onChange={(event) => {
                  const lead = (leads.data?.items ?? []).find(
                    (item) => item.id === event.target.value,
                  );
                  if (!lead) {
                    edit((current) => ({
                      ...current,
                      client: { ...current.client, crmLeadId: "" },
                    }));
                    return;
                  }
                  edit((current) => ({
                    ...current,
                    client: {
                      ...current.client,
                      crmLeadId: lead.id,
                      code: current.client.code || lead.leadCode,
                      primaryApplicant:
                        current.client.primaryApplicant ||
                        `${lead.firstName} ${lead.lastName}`.trim(),
                      mobile: current.client.mobile || lead.phone || "",
                      email: current.client.email || lead.email || "",
                      leadSource: current.client.leadSource || lead.leadSource || "",
                    },
                    productName: current.productName || lead.projectName || "",
                  }));
                }}
              >
                <option value="">Select a customer</option>
                {form.client.crmLeadId &&
                !(leads.data?.items ?? []).some((item) => item.id === form.client.crmLeadId) ? (
                  <option value={form.client.crmLeadId}>
                    {form.client.primaryApplicant || form.client.code || "Saved customer"}
                  </option>
                ) : null}
                {(leads.data?.items ?? []).map((lead) => (
                  <option key={lead.id} value={lead.id}>
                    {lead.leadCode} · {lead.firstName} {lead.lastName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Booking">
              <select
                className={selectClass}
                disabled={locked || Boolean(record?.form.bookingId)}
                value={form.bookingId}
                onChange={(event) => {
                  const booking = (bookings.data?.items ?? []).find(
                    (item) => item.id === event.target.value,
                  );
                  if (!booking || booking.status === "cancelled") {
                    if (booking?.status === "cancelled") {
                      toast.error("A cancelled booking cannot be linked to a new closure");
                    }
                    return;
                  }
                  edit((current) => ({
                    ...current,
                    bookingId: booking.id,
                    bookingDate: current.bookingDate || String(booking.bookingDate).slice(0, 10),
                    bookingOwnerName: booking.salesOwnerName,
                    developerName: current.developerName || booking.developerName || "",
                    productName: current.productName || booking.projectName || "",
                    projectId: current.projectId || booking.projectId,
                    client: {
                      ...current.client,
                      crmLeadId: current.client.crmLeadId || booking.leadId,
                      primaryApplicant:
                        current.client.primaryApplicant || booking.customerName || "",
                    },
                    property: {
                      ...current.property,
                      towerUnit: current.property.towerUnit || booking.unitReference || "",
                      property: current.property.property || booking.configuration || "",
                      grossValue:
                        current.property.grossValue ||
                        (booking.saleValueRs != null ? String(booking.saleValueRs) : ""),
                    },
                    payment: {
                      ...current.payment,
                      bookingAmount:
                        current.payment.bookingAmount ||
                        (booking.bookingAmountRs != null ? String(booking.bookingAmountRs) : ""),
                    },
                  }));
                }}
              >
                <option value="">Select a booking</option>
                {form.bookingId &&
                !(bookings.data?.items ?? []).some((item) => item.id === form.bookingId) ? (
                  <option value={form.bookingId}>{form.bookingOwnerName || "Saved booking"}</option>
                ) : null}
                {(bookings.data?.items ?? [])
                  .filter((item) => item.status !== "cancelled")
                  .map((booking) => (
                    <option key={booking.id} value={booking.id}>
                      {booking.customerName || "Customer"} · {booking.projectName || "Project"} ·{" "}
                      {String(booking.bookingDate).slice(0, 10)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Developer">
              <Input disabled value={form.developerName} />
            </Field>
            <Field label="CRM lead ID">
              <Input
                disabled={locked}
                value={form.client.crmLeadId}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, crmLeadId: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Client code">
              <Input
                disabled={locked}
                value={form.client.code}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, code: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Primary applicant *">
              <Input
                disabled={locked}
                value={form.client.primaryApplicant}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, primaryApplicant: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Client type">
              <Input disabled value={form.client.clientType} />
            </Field>
            <Field label="Mobile *">
              <Input
                disabled={locked}
                value={form.client.mobile}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, mobile: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Email *">
              <Input
                disabled={locked}
                value={form.client.email}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, email: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="PAN">
              <Input
                disabled={locked}
                value={form.client.pan}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, pan: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Date of birth">
              <Input
                type="date"
                disabled={locked}
                value={form.client.dateOfBirth}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, dateOfBirth: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Alternate email">
              <Input
                disabled={locked}
                value={form.client.alternateEmail}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, alternateEmail: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Alternate mobile">
              <Input
                disabled={locked}
                value={form.client.alternateMobile}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, alternateMobile: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Lead source">
              <Input
                disabled={locked}
                value={form.client.leadSource}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, leadSource: event.target.value },
                  }))
                }
              />
            </Field>
            <Field label="Google review link">
              <Input
                disabled={locked}
                value={form.client.googleReviewLink}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, googleReviewLink: event.target.value },
                  }))
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={form.client.homeLoanRequired}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: { ...current.client, homeLoanRequired: event.target.checked },
                  }))
                }
              />
              Home loan required
            </label>
            <Field label="Permanent address *" wide>
              <Input
                disabled={locked}
                value={form.client.permanent.address}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: {
                      ...current.client,
                      permanent: { ...current.client.permanent, address: event.target.value },
                    },
                  }))
                }
              />
            </Field>
            <label className="flex items-center gap-2 text-sm md:col-span-2">
              <input
                type="checkbox"
                disabled={locked}
                checked={form.client.sameAsPermanent}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: {
                      ...current.client,
                      sameAsPermanent: event.target.checked,
                      correspondence: event.target.checked
                        ? current.client.permanent
                        : current.client.correspondence,
                    },
                  }))
                }
              />
              Correspondence address same as permanent
            </label>
            <Field label="Correspondence address" wide>
              <Input
                disabled={locked || form.client.sameAsPermanent}
                value={form.client.correspondence.address}
                onChange={(event) =>
                  edit((current) => ({
                    ...current,
                    client: {
                      ...current.client,
                      correspondence: {
                        ...current.client.correspondence,
                        address: event.target.value,
                      },
                    },
                  }))
                }
              />
            </Field>
            <div className="md:col-span-2 space-y-2">
              <p className="text-sm font-medium">Co-applicants</p>
              {form.coApplicants.map((person, index) => (
                <div key={index} className="grid gap-2 md:grid-cols-3">
                  <Input
                    placeholder="Name"
                    disabled={locked}
                    value={person.name}
                    onChange={(event) =>
                      edit((current) => {
                        const coApplicants = [...current.coApplicants];
                        coApplicants[index] = { ...person, name: event.target.value };
                        return { ...current, coApplicants };
                      })
                    }
                  />
                  <Input
                    placeholder="Mobile"
                    disabled={locked}
                    value={person.mobile}
                    onChange={(event) =>
                      edit((current) => {
                        const coApplicants = [...current.coApplicants];
                        coApplicants[index] = { ...person, mobile: event.target.value };
                        return { ...current, coApplicants };
                      })
                    }
                  />
                  <Input
                    placeholder="Email"
                    disabled={locked}
                    value={person.email}
                    onChange={(event) =>
                      edit((current) => {
                        const coApplicants = [...current.coApplicants];
                        coApplicants[index] = { ...person, email: event.target.value };
                        return { ...current, coApplicants };
                      })
                    }
                  />
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() =>
                  patch({
                    coApplicants: [...form.coApplicants, { name: "", mobile: "", email: "" }],
                  })
                }
              >
                Add co-applicant
              </Button>
            </div>
          </Section>

          {record ? (
            <p className="text-sm text-slate-600">{record.incentiveNote}</p>
          ) : (
            <p className="text-sm text-slate-600">
              Save the draft first. Incentive stays at zero until an admin approves this TCF and the
              invoice is collected.
            </p>
          )}

          <Section title="Booking and transaction">
            <Field label="Segment *">
              <select
                className={selectClass}
                disabled={locked}
                value={form.segment}
                onChange={(event) => patch({ segment: event.target.value })}
              >
                {TCF_SEGMENTS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <Field label="Channel *">
              <select
                className={selectClass}
                disabled={locked}
                value={form.channel}
                onChange={(event) => patch({ channel: event.target.value })}
              >
                {TCF_CHANNELS.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <Field label="Currency *">
              <select
                className={selectClass}
                disabled={locked}
                value={form.currency}
                onChange={(event) => patch({ currency: event.target.value })}
              >
                {TCF_CURRENCIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>
            <Field label="Cool off end date *">
              <Input
                type="date"
                disabled={locked}
                value={form.coolOffEndDate}
                onChange={(event) => patch({ coolOffEndDate: event.target.value })}
              />
            </Field>
            <Field label="Product name *">
              <select
                className={`${selectClass} w-full dark:border-white/10 dark:bg-white/5 dark:text-white`}
                disabled={locked || projectsQuery.isLoading}
                value={productSelectValue}
                onChange={(event) => {
                  const value = event.target.value;
                  if (!value || value === UNMATCHED_PRODUCT_VALUE) return;
                  const project = projects.find((item) => item.id === value);
                  if (!project) return;
                  patch({ productName: project.name, projectId: project.id });
                }}
              >
                <option value="">
                  {projectsQuery.isLoading ? "Loading projects..." : "Select a project"}
                </option>
                {!projectsReady && form.projectId ? (
                  <option value={form.projectId}>
                    {form.productName.trim() || "Loading projects..."}
                  </option>
                ) : null}
                {productSelectValue === UNMATCHED_PRODUCT_VALUE ? (
                  <option value={UNMATCHED_PRODUCT_VALUE}>
                    {form.productName.trim() || "Saved project"}
                  </option>
                ) : null}
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              {projectsQuery.isError ? (
                <span className="text-xs text-red-400">Could not load projects</span>
              ) : null}
            </Field>
            <Field label="Deal closure date *">
              <Input
                type="date"
                disabled={locked}
                value={form.dealClosureDate}
                onChange={(event) => patch({ dealClosureDate: event.target.value })}
              />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={form.clientAccess}
                onChange={(event) => patch({ clientAccess: event.target.checked })}
              />
              Client access
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={form.initialPaymentVerified}
                onChange={(event) => patch({ initialPaymentVerified: event.target.checked })}
              />
              Initial payment verified (CPS only)
            </label>
            <Field label="Booking date">
              <Input
                type="date"
                disabled={locked || Boolean(form.bookingId)}
                value={form.bookingDate}
                onChange={(event) => patch({ bookingDate: event.target.value })}
              />
            </Field>
          </Section>

          <Section title="Commission and revenue">
            {(
              [
                ["bookingAmount", "Booking amount *"],
                ["chequeDetails", "Cheque / RTGS details *"],
                ["bankName", "Bank name *"],
                ["bankingDate", "Banking date *"],
                ["commissionSlabNotes", "Commission notes"],
                ["baseCommission", "Developer commission amount"],
                ["developerCommissionPercent", "Developer commission %"],
                ["hstNotes", "HST / tax notes"],
                ["taxAmount", "Tax amount"],
                ["sspNotes", "SSP notes"],
                ["sspAdjustment", "SSP adjustment"],
                ["loyaltyNotes", "Loyalty notes"],
                ["loyaltyDiscount", "Loyalty discount"],
                ["miscNotes", "Misc notes"],
                ["miscAdjustment", "Misc adjustment"],
                ["specialRemarks", "Special remarks"],
                ["netRevenue", "Net revenue *"],
                ["taxPercent", "Tax %"],
                ["managementShare", "Management share"],
              ] as const
            ).map(([key, label]) => (
              <Field key={key} label={label}>
                <Input
                  type={key === "bankingDate" ? "date" : "text"}
                  disabled={locked}
                  value={form.payment[key]}
                  onChange={(event) =>
                    edit((current) => ({
                      ...current,
                      payment: { ...current.payment, [key]: event.target.value },
                    }))
                  }
                />
              </Field>
            ))}
            {(
              [
                ["chequeBanked", "Cheque banked"],
                ["discountNote", "Discount note"],
                ["developerCollected", "Developer incentives collected"],
                ["developerDisbursed", "Developer incentives disbursed"],
                ["convertible", "Convertible deal"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={form.payment[key]}
                  onChange={(event) =>
                    edit((current) => ({
                      ...current,
                      payment: { ...current.payment, [key]: event.target.checked },
                    }))
                  }
                />
                {label}
              </label>
            ))}
            <Field label="Invoice status">
              <select
                className={selectClass}
                value={form.payment.invoiceStatus}
                disabled={!record || (record.status !== "approved" && !isAdmin)}
                onChange={(event) => {
                  const invoiceStatus = event.target.value as TcfForm["payment"]["invoiceStatus"];
                  if (!record) return;
                  mutations.invoice.mutate(
                    { id: record.id, invoiceStatus },
                    {
                      onSuccess: () => toast.success("Invoice status updated"),
                      onError: (error) => toast.error(getErrorMessage(error)),
                    },
                  );
                }}
              >
                {INVOICE_STATUSES.map((item) => (
                  <option key={item} value={item} disabled={!isAdmin && item === "collected"}>
                    {item.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </Field>
            {record && isAdmin && record.status === "approved" ? (
              <div className="flex flex-col gap-2 md:col-span-2">
                <span className="text-sm text-slate-500">Record installment</span>
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    value={collectionAmount}
                    inputMode="decimal"
                    placeholder="Amount"
                    className="w-36"
                    onChange={(event) => setCollectionAmount(event.target.value)}
                  />
                  <Input
                    type="date"
                    value={collectionDate}
                    className="w-44"
                    onChange={(event) => setCollectionDate(event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={mutations.collect.isPending}
                    onClick={() => {
                      const amountRs = Number(collectionAmount);
                      if (!Number.isFinite(amountRs) || amountRs <= 0 || !collectionDate) {
                        toast.error("Enter an amount and collection date");
                        return;
                      }
                      mutations.collect.mutate(
                        {
                          id: record.id,
                          amountRs,
                          collectedOn: collectionDate,
                          idempotencyKey: `tcf-${record.id}-${collectionDate}-${amountRs}`,
                        },
                        {
                          onSuccess: () => toast.success("Collection recorded"),
                          onError: (error) => toast.error(getErrorMessage(error)),
                        },
                      );
                    }}
                  >
                    Record collection
                  </Button>
                </div>
              </div>
            ) : null}
          </Section>

          <Section title="Employee attribution and sharing">
            <p className="text-sm text-amber-700 md:col-span-2">
              Share is not stored until you click Save. The total cannot go above 100. A 50% share
              counts as half a unit for appraisal and half the net revenue for incentive.
            </p>
            {form.shares.map((share, index) => (
              <div key={index} className="grid gap-2 md:col-span-2 md:grid-cols-3">
                <select
                  className={selectClass}
                  disabled={locked}
                  value={share.userId ?? ""}
                  onChange={(event) => {
                    const user = (users.data ?? []).find((item) => item.id === event.target.value);
                    edit((current) => {
                      const shares = [...current.shares];
                      const currentShare = shares[index] ?? share;
                      shares[index] = {
                        ...currentShare,
                        userId: user?.id ?? null,
                        employeeName: user?.name ?? currentShare.employeeName,
                      };
                      return { ...current, shares };
                    });
                  }}
                >
                  <option value="">Employee</option>
                  {(users.data ?? []).map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
                <Input
                  placeholder="Employee name"
                  disabled={locked}
                  value={share.employeeName}
                  onChange={(event) =>
                    edit((current) => {
                      const shares = [...current.shares];
                      const currentShare = shares[index] ?? share;
                      shares[index] = { ...currentShare, employeeName: event.target.value };
                      return { ...current, shares };
                    })
                  }
                />
                <Input
                  placeholder="Share %"
                  disabled={locked}
                  value={share.sharePercent}
                  onChange={(event) =>
                    edit((current) => {
                      const shares = [...current.shares];
                      const currentShare = shares[index] ?? share;
                      shares[index] = { ...currentShare, sharePercent: event.target.value };
                      return { ...current, shares };
                    })
                  }
                />
              </div>
            ))}
            <div className="md:col-span-2 flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={locked}
                onClick={() =>
                  patch({
                    shares: [...form.shares, { userId: null, employeeName: "", sharePercent: "" }],
                  })
                }
              >
                Add share
              </Button>
              <span className="text-sm">Total {shareTotal.toFixed(2)}%</span>
            </div>
          </Section>

          <Section title="Documents">
            <p className="text-sm text-slate-500 md:col-span-2">
              Save the draft, then upload the booking proof. The file name is stored only after the
              upload succeeds. {record ? "" : "Save once before choosing a file."}
            </p>
            {form.documents.map((document, index) => (
              <div key={index} className="grid gap-2 md:col-span-2 md:grid-cols-3">
                <select
                  className={selectClass}
                  disabled={locked}
                  value={document.category}
                  onChange={(event) =>
                    edit((current) => {
                      const documents = [...current.documents];
                      documents[index] = { ...document, category: event.target.value };
                      return { ...current, documents };
                    })
                  }
                >
                  <option value="booking">Booking document</option>
                  <option value="loan">Loan document</option>
                  <option value="payment_plan">Payment plan proof</option>
                  <option value="welcome">Onboarding welcome call</option>
                </select>
                <Input
                  placeholder="Document type"
                  disabled={locked}
                  value={document.documentType}
                  onChange={(event) =>
                    edit((current) => {
                      const documents = [...current.documents];
                      documents[index] = { ...document, documentType: event.target.value };
                      return { ...current, documents };
                    })
                  }
                />
                <Input
                  type="file"
                  disabled={locked || !record || mutations.upload.isPending}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file || !record) return;
                    void mutations.upload
                      .mutateAsync({
                        id: record.id,
                        file,
                        category: document.category,
                        documentType: document.documentType,
                      })
                      .then(() => {
                        dirty.current = false;
                        toast.success("Document uploaded");
                      })
                      .catch((error: unknown) => {
                        setErrors([getErrorMessage(error)]);
                        toast.error(getErrorMessage(error));
                      });
                  }}
                />
                {document.fileName ? (
                  <p className="text-xs text-slate-500 md:col-span-3">{document.fileName}</p>
                ) : null}
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={locked}
              onClick={() =>
                patch({
                  documents: [
                    ...form.documents,
                    {
                      category: "booking",
                      documentType: "",
                      fileName: "",
                      storageKey: "",
                      contentType: "",
                    },
                  ],
                })
              }
            >
              Add document
            </Button>
          </Section>

          <Section title="Review and submission">
            <div className="md:col-span-2 space-y-2 text-sm">
              <p>
                Gross developer commission{" "}
                {grossDeveloperCommission(
                  form.property.totalConsideration || form.property.grossValue,
                  form.payment.developerCommissionPercent,
                ) ?? "—"}
                . Net revenue stays the amount entered below, excluding GST and before internal
                expenses.
              </p>
              <p>
                Booking owner {form.bookingOwnerName || "not linked"}. Lead reassignment does not
                change this credit.
              </p>
              {errors.length > 0 ? (
                <ul className="list-disc pl-5 text-rose-600">
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">No validation errors on this form.</p>
              )}
            </div>
            <div className="grid gap-2 md:col-span-2 md:grid-cols-2">
              {TCF_FLAGS.map((flag) => (
                <label key={flag} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={Boolean(form.flags[flag])}
                    onChange={(event) =>
                      edit((current) => ({
                        ...current,
                        flags: { ...current.flags, [flag]: event.target.checked },
                      }))
                    }
                  />
                  {flag}
                </label>
              ))}
            </div>
          </Section>

          {record ? (
            <Section title="History">
              <ul className="space-y-1 text-sm md:col-span-2">
                {record.events.map((event) => (
                  <li key={event.id}>
                    {new Date(event.createdAt).toLocaleString()} — {event.action}
                    {event.note ? `: ${event.note}` : ""}
                  </li>
                ))}
                {record.events.length === 0 ? <li>No history yet.</li> : null}
              </ul>
            </Section>
          ) : null}

          {record && isAdmin && record.status === "pending_approval" ? (
            <section className="flex flex-wrap items-end gap-2 rounded-lg border p-4">
              <Button
                type="button"
                onClick={() =>
                  mutations.approve.mutate(record.id, {
                    onSuccess: () => toast.success("TCF approved"),
                    onError: (error) => toast.error(getErrorMessage(error)),
                  })
                }
              >
                Approve
              </Button>
              <Input
                placeholder="Rejection reason"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  mutations.reject.mutate(
                    { id: record.id, reason },
                    {
                      onSuccess: () => toast.success("TCF rejected"),
                      onError: (error) => toast.error(getErrorMessage(error)),
                    },
                  )
                }
              >
                Reject
              </Button>
            </section>
          ) : null}

          {record && (record.status === "draft" || record.status === "rejected") ? (
            <section className="flex flex-wrap items-end gap-2 rounded-lg border p-4">
              <Field label="Request deletion (duplicate reason)">
                <Input
                  value={duplicateReason}
                  onChange={(event) => setDuplicateReason(event.target.value)}
                  placeholder="Why this TCF should be removed"
                />
              </Field>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  mutations.remove.mutate(record.id, {
                    onSuccess: () => {
                      toast.success(
                        duplicateReason ? `Deleted. ${duplicateReason}` : "TCF deleted",
                      );
                      router.push("/tcf");
                    },
                    onError: (error) => toast.error(getErrorMessage(error)),
                  })
                }
              >
                Delete TCF
              </Button>
            </section>
          ) : null}
        </div>
      </PagePanel>
    </div>
  );
}
