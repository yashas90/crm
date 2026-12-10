"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { useDevelopers, useRenameDeveloper } from "@/hooks/use-projects";
import { useSession } from "@/hooks/use-session";
import { getErrorMessage } from "@/lib/errors";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import Link from "next/link";
import { useState } from "react";

export default function DevelopersPage() {
  const { ready, isAdmin, isManager } = useSession();
  const canManage = isAdmin || isManager;
  const developers = useDevelopers(ready);
  const rename = useRenameDeveloper();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function save(name: string) {
    setError("");
    try {
      await rename.mutateAsync({ name, nextName: drafts[name] ?? name });
    } catch (caught) {
      setError(getErrorMessage(caught, "The developer could not be renamed."));
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Developers"
        description="Developers are the names already stored on projects. Adding one starts a project."
        actions={
          canManage ? (
            <Button asChild>
              <Link href="/projects/new">Add developer</Link>
            </Button>
          ) : null
        }
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {developers.isError ? (
        <p className="text-sm text-destructive">The developer list could not be loaded.</p>
      ) : (
        <PagePanel title="Developer list">
          <div className="space-y-3">
            {(developers.data ?? []).map((developer) => (
              <div key={developer.name} className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={`Developer ${developer.name}`}
                  value={drafts[developer.name] ?? developer.name}
                  disabled={!canManage}
                  onChange={(event) =>
                    setDrafts((current) => ({ ...current, [developer.name]: event.target.value }))
                  }
                />
                <span className="text-sm text-muted-foreground">{developer.projects} projects</span>
                <Button asChild variant="outline" size="sm">
                  <Link href={`/projects?developer=${encodeURIComponent(developer.name)}`}>
                    View projects
                  </Link>
                </Button>
                {canManage ? (
                  <Button type="button" size="sm" onClick={() => void save(developer.name)}>
                    Save
                  </Button>
                ) : null}
              </div>
            ))}
            {developers.data?.length === 0 ? (
              <p className="text-sm text-muted-foreground">No developers yet.</p>
            ) : null}
          </div>
        </PagePanel>
      )}
    </div>
  );
}
