"use client";

import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { WhatsAppSubnav } from "@/components/whatsapp/whatsapp-subnav";
import { useSession } from "@/hooks/use-session";

export default function WhatsAppLayout({ children }: { children: React.ReactNode }) {
  const { ready, isAdmin } = useSession();

  if (ready && !isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="WhatsApp"
          description="Blast campaigns, inbox replies, WhatsApp leads, and reports."
        />
        <AccessDeniedEmptyState description="Only admins can access WhatsApp Blaster." />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="WhatsApp"
        description="Blast campaigns, inbox replies, WhatsApp leads, and reports — separate from the main CRM pipeline."
      />
      {ready ? (
        <>
          <WhatsAppSubnav />
          {children}
        </>
      ) : null}
    </div>
  );
}
