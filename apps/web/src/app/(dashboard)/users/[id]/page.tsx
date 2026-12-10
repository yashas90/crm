"use client";

import { AccessDeniedEmptyState } from "@/components/common/access-denied-empty-state";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { UserForm } from "@/components/users/user-form";
import { usePermissions } from "@/hooks/use-permissions";
import { useUser } from "@/hooks/use-users";
import { Button } from "@propninja/ui/button";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";

function UserDetailPageContent() {
  const { id } = useParams<{ id: string }>();
  const userId = id ?? "";
  const searchParams = useSearchParams();
  const readOnly = searchParams.get("view") === "1";
  const { ready, canUpdateUser, canViewUsers } = usePermissions();
  const userQuery = useUser(userId, { enabled: ready && canViewUsers });

  if (ready && !canViewUsers) {
    return (
      <div className="space-y-4">
        <PageHeader title="User" description="You do not have access to this profile." />
        <AccessDeniedEmptyState />
      </div>
    );
  }

  if (userQuery.isLoading) {
    return <p className="text-muted-foreground">Loading user...</p>;
  }

  if (userQuery.isError || !userQuery.data) {
    return (
      <div className="space-y-3">
        <p className="text-destructive">Unable to load user.</p>
        <Button asChild variant="outline">
          <Link href="/users">Back to users</Link>
        </Button>
      </div>
    );
  }

  const user = userQuery.data;
  const canEdit = canUpdateUser && !readOnly;

  return (
    <div className="space-y-6">
      <PageHeader title={readOnly ? "View User" : "Edit User"} description={user.name} />
      <PagePanel title="Account">
        <UserForm mode="edit" user={user} readOnly={!canEdit} />
      </PagePanel>
    </div>
  );
}

export default function UserDetailPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading user...</p>}>
      <UserDetailPageContent />
    </Suspense>
  );
}
