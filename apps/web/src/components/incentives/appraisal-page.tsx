"use client";

import { InrInput } from "@/components/common/inr-input";
import { QuarterSwitcher } from "@/components/incentives/quarter-switcher";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import {
  type AppraisalResult,
  useAppraisal,
  useOpenTeamPeriod,
  useSaveIncentiveProfile,
} from "@/hooks/use-incentives";
import { useSession } from "@/hooks/use-session";
import { useUsers } from "@/hooks/use-users";
import { getErrorMessage } from "@/lib/errors";
import { DESIGNATIONS, INCENTIVE_BANDS, currentQuarterKey, inr } from "@/lib/tcf-form";
import { toast } from "@/lib/toast";
import { Button } from "@propninja/ui/button";
import { useState } from "react";

export function AppraisalPageContent() {
  const { isAdmin, isManager, ready } = useSession();
  const [quarter, setQuarter] = useState(currentQuarterKey);
  const query = useAppraisal(quarter);
  const canSeeAll = isAdmin || isManager;
  const mine = query.data?.results[0];

  if (!ready) return <p className="text-sm text-slate-500">Loading appraisal…</p>;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Appraisal policy — sales team"
        description="Gold sheet appraisal · Location: Bangalore · Department: Sales"
      />
      <PagePanel title="Quarter and counting rules">
        <p className="max-w-3xl text-sm text-muted-foreground">
          A unit counts for the booking owner only after the invoice is raised and the commission is
          fully collected. The target uses the designation at the start of the quarter. Until that
          opening designation is on record, the quarter stays pending. Approval recommends a 10%
          hike from the first day of the next month and does not change salary.
        </p>
        <div className="mt-4">
          <QuarterSwitcher quarter={quarter} onChange={setQuarter} />
        </div>
      </PagePanel>
      {query.isError ? (
        <p className="text-sm text-rose-600">{getErrorMessage(query.error)}</p>
      ) : null}
      <PolicyTable rows={query.data?.policy ?? []} />
      {!canSeeAll && mine ? (
        <AgentResult result={mine} quarterName={query.data?.quarter.name ?? ""} />
      ) : null}
      {isAdmin ? <TeamPeriodForm /> : null}
      {canSeeAll ? (
        <PagePanel title="Team results">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-100 text-xs uppercase dark:bg-slate-900">
                <tr>
                  <th className="px-3 py-2">Agent</th>
                  <th className="px-3 py-2">Designation</th>
                  <th className="px-3 py-2">Band</th>
                  <th className="px-3 py-2">Monthly basic</th>
                  <th className="px-3 py-2">Effective from</th>
                  <th className="px-3 py-2">Sales</th>
                  <th className="px-3 py-2">Units</th>
                  <th className="px-3 py-2">Hike</th>
                  <th className="px-3 py-2">Recommended basic</th>
                </tr>
              </thead>
              <tbody>
                {(query.data?.results ?? []).map((result) =>
                  isAdmin ? (
                    <AdminResultRow key={result.userId} result={result} />
                  ) : (
                    <tr key={result.userId} className="border-t">
                      <td className="px-3 py-2">{result.name}</td>
                      <td className="px-3 py-2">
                        {result.designation ?? "Pending — opening designation is not on record"}
                      </td>
                      <td className="px-3 py-2">{result.band ?? "—"}</td>
                      <td className="px-3 py-2">
                        {result.monthlyBasic == null ? "—" : inr(result.monthlyBasic)}
                      </td>
                      <td className="px-3 py-2">—</td>
                      <td className="px-3 py-2">
                        {countedLabel(result.countedSales, result.sharedPending, result.minSales)}
                      </td>
                      <td className="px-3 py-2">
                        {countedLabel(result.countedUnits, result.sharedPending, result.minUnits)}
                      </td>
                      <td className="px-3 py-2">
                        {result.mapped
                          ? result.eligible
                            ? result.hikeAmount == null
                              ? "Eligible"
                              : `Eligible ${inr(result.hikeAmount)}`
                            : "Not eligible"
                          : "Not mapped"}
                      </td>
                      <td className="px-3 py-2">
                        {result.recommendedBasic == null ? "—" : inr(result.recommendedBasic)}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        </PagePanel>
      ) : null}
    </div>
  );
}

function PolicyTable({
  rows,
}: {
  rows: {
    designation: string;
    grade: string | null;
    minSales: number;
    minUnits: number;
    hikePercent: number;
  }[];
}) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="min-w-full text-left text-sm">
        <thead className="bg-slate-200 text-xs uppercase">
          <tr>
            <th className="px-3 py-2">Designation</th>
            <th className="px-3 py-2">Grade</th>
            <th className="px-3 py-2">Minimum closures / units</th>
            <th className="px-3 py-2">Appraisal hike</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.designation} className="border-t">
              <td className="px-3 py-2">{row.designation}</td>
              <td className="px-3 py-2">{row.grade ?? "—"}</td>
              <td className="px-3 py-2">
                {row.minSales} sales / {row.minUnits} units
              </td>
              <td className="px-3 py-2">{Math.round(row.hikePercent * 100)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="space-y-1 px-3 py-3 text-sm text-slate-600">
        <li>Appraisals are calculated on a calendar quarter basis (JFM, AMJ, JAS, OND).</li>
        <li>
          Appraisal slabs are effective only after the invoice is raised and payment is collected.
        </li>
        <li>All appraisals are based strictly on individual contribution.</li>
      </ul>
    </div>
  );
}

function countedLabel(count: number, pending: number | undefined, target: number | null) {
  const value = pending && count === 0 ? "Pending" : String(count);
  return `${value}${target != null ? ` / ${target}` : ""}`;
}

function TeamPeriodForm() {
  const users = useUsers(undefined, { enabled: true });
  const save = useOpenTeamPeriod();
  const [userId, setUserId] = useState("");
  const [leaderUserId, setLeaderUserId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState("");
  const people = users.data ?? [];
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-lg border p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!userId || !leaderUserId || !effectiveFrom) {
          toast.error("Choose both people and an effective date");
          return;
        }
        save.mutate(
          { userId, leaderUserId, effectiveFrom },
          {
            onSuccess: () => toast.success("Team membership recorded"),
            onError: (error) => toast.error(getErrorMessage(error)),
          },
        );
      }}
    >
      <label className="text-sm">
        Employee
        <select
          className="mt-1 block h-9 rounded-md border bg-transparent px-2"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
        >
          <option value="">Select</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Leader
        <select
          className="mt-1 block h-9 rounded-md border bg-transparent px-2"
          value={leaderUserId}
          onChange={(event) => setLeaderUserId(event.target.value)}
        >
          <option value="">Select</option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Effective from
        <input
          type="date"
          required
          className="mt-1 block h-9 rounded-md border bg-transparent px-2"
          value={effectiveFrom}
          onChange={(event) => setEffectiveFrom(event.target.value)}
        />
      </label>
      <Button type="submit" variant="outline" disabled={save.isPending}>
        Record membership
      </Button>
    </form>
  );
}

function AgentResult({ result, quarterName }: { result: AppraisalResult; quarterName: string }) {
  return (
    <div className="grid gap-3 rounded-lg border p-4 md:grid-cols-3">
      <p>
        <span className="text-slate-500">Designation</span>
        <br />
        {result.designation ?? "Pending — opening designation is not on record"}
      </p>
      <p>
        <span className="text-slate-500">Quarter</span>
        <br />
        {quarterName}
      </p>
      <p>
        <span className="text-slate-500">Grade</span>
        <br />
        {result.designation == null
          ? "Pending"
          : result.mapped
            ? (result.grade ?? "None")
            : "Not mapped"}
      </p>
      <p>
        <span className="text-slate-500">Counted sales</span>
        <br />
        {countedLabel(result.countedSales, result.sharedPending, result.minSales)}
      </p>
      <p>
        <span className="text-slate-500">Counted units</span>
        <br />
        {countedLabel(result.countedUnits, result.sharedPending, result.minUnits)}
      </p>
      <p>
        <span className="text-slate-500">10% hike</span>
        <br />
        {result.designation == null
          ? "Pending"
          : result.eligible
            ? `Eligible · ${inr(result.hikeAmount)}`
            : "Not eligible"}
      </p>
      <p>
        <span className="text-slate-500">Recommended basic</span>
        <br />
        {inr(result.recommendedBasic)}
      </p>
    </div>
  );
}

function AdminResultRow({ result }: { result: AppraisalResult }) {
  const save = useSaveIncentiveProfile();
  const [designation, setDesignation] = useState(result.designation ?? "");
  const [band, setBand] = useState(result.band ?? "");
  const [basic, setBasic] = useState<number | null>(
    result.salaryHistoryPending ? null : result.monthlyBasic,
  );
  const [effectiveFrom, setEffectiveFrom] = useState("");

  return (
    <tr className="border-t">
      <td className="px-3 py-2">{result.name}</td>
      <td className="px-3 py-2">
        <select
          className="h-9 max-w-56 rounded-md border bg-transparent px-2 text-sm"
          value={designation}
          onChange={(event) => setDesignation(event.target.value)}
        >
          <option value="">Not mapped</option>
          {DESIGNATIONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <select
          className="h-9 rounded-md border bg-transparent px-2 text-sm"
          value={band}
          onChange={(event) => setBand(event.target.value)}
        >
          <option value="">Not set</option>
          {INCENTIVE_BANDS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-2">
        <InrInput className="w-36" value={basic} onChange={setBasic} />
      </td>
      <td className="px-3 py-2">
        <input
          type="date"
          className="h-9 rounded-md border bg-transparent px-2 text-sm"
          value={effectiveFrom}
          onChange={(event) => setEffectiveFrom(event.target.value)}
        />
      </td>
      <td className="px-3 py-2">
        {countedLabel(result.countedSales, result.sharedPending, result.minSales)}
      </td>
      <td className="px-3 py-2">
        {countedLabel(result.countedUnits, result.sharedPending, result.minUnits)}
      </td>
      <td className="px-3 py-2">
        {result.mapped
          ? result.eligible
            ? `Eligible ${inr(result.hikeAmount)}`
            : "Not eligible"
          : "Not mapped"}
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          <span>{inr(result.recommendedBasic)}</span>
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => {
              if (basic == null || !effectiveFrom) {
                toast.error("Enter the monthly basic and the date it takes effect");
                return;
              }
              const monthlyBasic = basic;
              save.mutate(
                {
                  userId: result.userId,
                  designation: designation || null,
                  band: band || null,
                  monthlyBasic,
                  effectiveFrom,
                },
                {
                  onSuccess: () => toast.success("Appraisal profile saved"),
                  onError: (error) => toast.error(getErrorMessage(error)),
                },
              );
            }}
          >
            Save
          </Button>
        </div>
      </td>
    </tr>
  );
}
