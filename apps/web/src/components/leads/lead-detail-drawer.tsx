"use client";

import { LeadInboxPreview } from "@/components/leads/lead-inbox-preview";
import { Button } from "@propninja/ui/button";
import { X } from "lucide-react";
import { useEffect } from "react";

type LeadDetailDrawerProps = {
  leadId: string | null;
  onClose: () => void;
};

export function LeadDetailDrawer({ leadId, onClose }: LeadDetailDrawerProps) {
  const open = Boolean(leadId);

  useEffect(() => {
    if (!open) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !leadId) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label="Close customer details"
        onClick={onClose}
      />
      <aside
        aria-label="Customer details"
        data-testid="lead-detail-drawer"
        className="relative z-10 flex h-full w-full min-w-0 flex-col border-l border-border bg-background shadow-xl lg:w-[450px]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Customer</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          <LeadInboxPreview leadId={leadId} />
        </div>
      </aside>
    </div>
  );
}
