"use client";

import { FinanceLedger } from "@/components/layout/finance-ledger";
import type { ReactNode } from "react";

export function FinanceWorkspace({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-4">
      <FinanceLedger />
      {children}
    </div>
  );
}
