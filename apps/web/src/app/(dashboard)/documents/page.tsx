"use client";

import { DocumentsLibrary } from "@/components/documents/documents-library";
import { FinanceWorkspace } from "@/components/layout/finance-workspace";

export default function DocumentsPage() {
  return (
    <FinanceWorkspace>
      <DocumentsLibrary />
    </FinanceWorkspace>
  );
}
