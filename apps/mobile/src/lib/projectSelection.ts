export function projectSelectionLabel(project: {
  name: string;
  builderName?: string | null;
}): string {
  const developer = project.builderName?.trim();
  return developer ? `${developer} · ${project.name}` : project.name;
}
