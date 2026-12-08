"use client";

import { SimpleProjectForm } from "@/components/projects/simple-project-form";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

function NewProjectForm() {
  const developer = useSearchParams().get("developer") ?? "";
  return <SimpleProjectForm initialDeveloper={developer} />;
}

export default function NewProjectPage() {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Loading…</p>}>
      <NewProjectForm />
    </Suspense>
  );
}
