"use client";

import { QuarterSwitcher } from "@/components/incentives/quarter-switcher";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useTeamIncentive } from "@/hooks/use-incentives";
import { getErrorMessage } from "@/lib/errors";
import { currentQuarterKey, inr } from "@/lib/tcf-form";
import { useState } from "react";

export function TeamIncentive() {
  const [quarter, setQuarter] = useState(currentQuarterKey);
  const query = useTeamIncentive(quarter);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Team incentive"
        description="N2 and N3 use team net revenue and a threshold of team gross salary, including the leader."
      />
      <PagePanel title="Quarter">
        <p className="max-w-3xl text-sm text-muted-foreground">
          N1 individual incentive uses unshared self business. The mentor bonus is 10% of the
          team&apos;s base-slab incentives after collected team revenue is above 6 times its gross
          salary, excluding the N1. The bonus uses the 80/20 split and is not added again as
          ordinary incentive. Another employee&apos;s salary is not shown here.
        </p>
        <div className="mt-4">
          <QuarterSwitcher quarter={quarter} onChange={setQuarter} />
        </div>
      </PagePanel>
      {query.data?.note ? <p className="text-sm text-amber-700">{query.data.note}</p> : null}
      {query.isError ? (
        <p className="text-sm text-rose-600">{getErrorMessage(query.error)}</p>
      ) : null}
      <PagePanel title="Team payouts">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-100 text-xs uppercase dark:bg-slate-900">
              <tr>
                <th className="px-3 py-2">Agent</th>
                <th className="px-3 py-2">Band</th>
                <th className="px-3 py-2">Counted self</th>
                <th className="px-3 py-2">Counted team</th>
                <th className="px-3 py-2">Confirm self</th>
                <th className="px-3 py-2">Confirm team</th>
                <th className="px-3 py-2">Provisional</th>
                <th className="px-3 py-2">Earned</th>
                <th className="px-3 py-2">Pay + adv</th>
                <th className="px-3 py-2">Due</th>
              </tr>
            </thead>
            <tbody>
              {(query.data?.members ?? []).map((member) => (
                <tr key={member.userId} className="border-t">
                  <td className="px-3 py-2">{member.name}</td>
                  <td className="px-3 py-2">{member.band ?? "—"}</td>
                  <td className="px-3 py-2">{inr(member.payout.countedSelfNr)}</td>
                  <td className="px-3 py-2">{inr(member.payout.countedTeamNr)}</td>
                  <td className="px-3 py-2">{inr(member.payout.confirmSelfNr)}</td>
                  <td className="px-3 py-2">{inr(member.payout.confirmTeamNr)}</td>
                  <td className="px-3 py-2">{inr(member.payout.provisional)}</td>
                  <td className="px-3 py-2">{inr(member.payout.earned)}</td>
                  <td className="px-3 py-2">{inr(member.payout.payAdv)}</td>
                  <td className="px-3 py-2">{inr(member.payout.due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PagePanel>
    </div>
  );
}
