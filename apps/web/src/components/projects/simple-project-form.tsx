"use client";

import { PageHeader, PagePanel } from "@/components/layout/page-header";
import {
  useCreateProject,
  useDevelopers,
  useProject,
  useUpdateProject,
} from "@/hooks/use-projects";
import { getErrorMessage } from "@/lib/errors";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { Label } from "@propninja/ui/label";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Matches the existing project form default. The column is required and has no database default. */
const SIMPLE_PROJECT_TYPE = "residential" as const;

const selectClass =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";

export function SimpleProjectForm({
  projectId,
  initialDeveloper = "",
}: {
  projectId?: string;
  initialDeveloper?: string;
}) {
  const router = useRouter();
  const editing = Boolean(projectId);
  const project = useProject(projectId ?? "", { enabled: editing });
  const developers = useDevelopers();
  const create = useCreateProject();
  const update = useUpdateProject();
  const [developerChoice, setDeveloperChoice] = useState(initialDeveloper ? "new" : "");
  const [newDeveloper, setNewDeveloper] = useState(initialDeveloper);
  const [name, setName] = useState("");
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const row = project.data;
    if (!row) return;
    setName(row.name);
    setAvailable(row.availability);
    setDeveloperChoice(row.builderName ?? "new");
    setNewDeveloper(row.builderName ?? "");
  }, [project.data]);

  const developer = developerChoice === "new" ? newDeveloper.trim() : developerChoice.trim();
  const pending = create.isPending || update.isPending;

  async function submit() {
    setError("");
    if (!developer || !name.trim()) {
      setError("Choose a developer and enter a project name.");
      return;
    }
    try {
      if (editing && projectId) {
        await update.mutateAsync({
          projectId,
          payload: { name: name.trim(), builderName: developer, availability: available },
        });
      } else {
        await create.mutateAsync({
          name: name.trim(),
          builderName: developer,
          projectType: SIMPLE_PROJECT_TYPE,
          availability: available,
        });
      }
      router.push("/projects");
    } catch (caught) {
      setError(getErrorMessage(caught, "The project could not be saved."));
    }
  }

  if (editing && project.isLoading) {
    return <p className="text-sm text-muted-foreground">Loading project…</p>;
  }

  const names = developers.data?.map((row) => row.name) ?? [];

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <PageHeader
        title={editing ? "Edit project" : "Add project"}
        description="A developer can have more than one project. Status stays new until it is changed in the existing project details."
      />
      <PagePanel title="Project">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="developer">Developer</Label>
            <select
              id="developer"
              className={selectClass}
              value={developerChoice}
              onChange={(event) => setDeveloperChoice(event.target.value)}
            >
              <option value="">Select a developer</option>
              {names.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
              <option value="new">Add a developer</option>
            </select>
            {developerChoice === "new" ? (
              <Input
                aria-label="New developer name"
                value={newDeveloper}
                onChange={(event) => setNewDeveloper(event.target.value)}
                placeholder="Developer name"
              />
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="project-name">Project name</Label>
            <Input
              id="project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={available}
              onChange={(event) => setAvailable(event.target.checked)}
            />
            Available
          </label>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void submit()} disabled={pending}>
              {pending ? "Saving..." : "Save"}
            </Button>
            <Button asChild type="button" variant="outline">
              <Link href="/projects">Cancel</Link>
            </Button>
            {editing && projectId ? (
              <Button asChild type="button" variant="ghost">
                <Link href={`/projects/${projectId}?advanced=1`}>More project details</Link>
              </Button>
            ) : null}
          </div>
        </div>
      </PagePanel>
    </div>
  );
}
