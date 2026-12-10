"use client";

import { QuarterSwitcher } from "@/components/incentives/quarter-switcher";
import { QuarterlyDisbursement } from "@/components/incentives/quarterly-disbursement";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useSession } from "@/hooks/use-session";
import { currentQuarterKey } from "@/lib/tcf-form";
import { useState } from "react";

export function IncentiveDisbursement() {
  const { isAdmin, ready } = useSession();
  const [quarter, setQuarter] = useState(currentQuarterKey);

  if (!ready) return <p className="text-sm text-slate-500">Loading disbursements…</p>;
  if (!isAdmin) {
    return <p className="text-sm">Only an admin can mark a quarterly incentive as disbursed.</p>;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quarterly disbursement"
        description="Bundles the approved months in the selected quarter. Marking disbursed records that payroll has paid the quarter."
      />
      <PagePanel title="Quarter">
        <QuarterSwitcher quarter={quarter} onChange={setQuarter} />
      </PagePanel>
      <PagePanel title="Disbursement register">
        <QuarterlyDisbursement quarter={quarter} />
      </PagePanel>
    </div>
  );
}
