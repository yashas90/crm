"use client";

import { PageHeader } from "@/components/layout/page-header";
import { usePermissions } from "@/hooks/use-permissions";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function NewUserPage() {
  const router = useRouter();
  const { ready, isAdmin } = usePermissions();

  useEffect(() => {
    if (ready) {
      router.replace("/users");
    }
  }, [ready, router]);

  if (ready && !isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader title="Add user" description="Redirecting..." />
        <p className="text-muted-foreground">Redirecting...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Add user" description="Redirecting to users..." />
      <p className="text-muted-foreground">Redirecting to users...</p>
    </div>
  );
}
