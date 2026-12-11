"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useTcfMutations, useTransactionClosures } from "@/hooks/use-transaction-closures";
import { getErrorMessage } from "@/lib/errors";
import { inr } from "@/lib/tcf-form";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const STATUSES = ["", "draft", "pending_approval", "approved", "rejected"] as const;

export function TcfList() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const list = useTransactionClosures(search, status);
  const { duplicate, remove } = useTcfMutations();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (list.data?.items ?? []).find((item) => item.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Transaction closure"
        description="Incentive is counted only after an admin approves the TCF, and it stays provisional until the invoice is collected."
        actions={
          <Button type="button" onClick={() => router.push("/tcf/new")}>
            New TCF
          </Button>
        }
      />
      <PagePanel title="Filters">
        <div className="flex flex-wrap gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search code, product, or client"
            className="max-w-sm"
          />
          <select
            className="h-10 rounded-md border bg-transparent px-3 text-sm"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            {STATUSES.map((item) => (
              <option key={item || "all"} value={item}>
                {item ? item.replaceAll("_", " ") : "All statuses"}
              </option>
            ))}
          </select>
        </div>
      </PagePanel>
      {list.isLoading ? <p className="text-sm text-slate-500">Loading closures…</p> : null}
      {list.isError ? <p className="text-sm text-rose-600">{getErrorMessage(list.error)}</p> : null}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <PagePanel title="Closures">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-100 text-xs uppercase dark:bg-slate-900">
                <tr>
                  <th className="px-3 py-2">TCF</th>
                  <th className="px-3 py-2">Client</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Closure</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Invoice</th>
                  <th className="px-3 py-2">Net revenue</th>
                  <th className="px-3 py-2">Incentive</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {(list.data?.items ?? []).map((item) => (
                  <tr
                    key={item.id}
                    className="cursor-pointer border-t"
                    tabIndex={0}
                    onClick={() => setSelectedId(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                  >
                    <td className="px-3 py-2 font-medium">
                      <Link href={`/tcf/${item.id}`} className="text-sky-700 hover:underline">
                        {item.tcfCode}
                      </Link>
                    </td>
                    <td className="px-3 py-2">{item.primaryApplicant || "—"}</td>
                    <td className="px-3 py-2">{item.productName || "—"}</td>
                    <td className="px-3 py-2">{item.dealClosureDate || "—"}</td>
                    <td className="px-3 py-2 capitalize">{item.status.replaceAll("_", " ")}</td>
                    <td className="px-3 py-2">{item.invoiceStatus.replaceAll("_", " ")}</td>
                    <td className="px-3 py-2">{inr(item.netRevenue)}</td>
                    <td className="px-3 py-2 text-slate-500">{item.incentiveNote}</td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() =>
                            duplicate.mutate(item.id, {
                              onSuccess: (copy) => router.push(`/tcf/${copy.id}`),
                              onError: (error) => toast.error(getErrorMessage(error)),
                            })
                          }
                        >
                          Duplicate
                        </Button>
                        {item.status === "draft" || item.status === "rejected" ? (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() =>
                              remove.mutate(item.id, {
                                onError: (error) => toast.error(getErrorMessage(error)),
                              })
                            }
                          >
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {list.data && list.data.items.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-slate-500" colSpan={9}>
                      No transaction closures yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </PagePanel>
        <aside
          aria-label="Selected closure"
          className="space-y-2 rounded-xl border border-border p-4 text-sm"
        >
          {selected ? (
            <>
              <h2 className="text-base font-semibold">{selected.tcfCode}</h2>
              <p>{selected.primaryApplicant || "No client name"}</p>
              <p>{selected.productName || "No product"}</p>
              <p className="capitalize">{selected.status.replaceAll("_", " ")}</p>
              <p>Net revenue {inr(selected.netRevenue)}</p>
              <p className="text-muted-foreground">{selected.incentiveNote}</p>
              <Link className="underline" href={`/tcf/${selected.id}`}>
                Open closure
              </Link>
            </>
          ) : (
            <p className="text-muted-foreground">
              Select a closure to see the client, status, and net revenue.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
