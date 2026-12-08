export function normalizeDeveloperName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function developerKey(value: string): string {
  return normalizeDeveloperName(value).toLocaleLowerCase();
}

export type DeveloperRenamePlan =
  | { action: "unchanged" }
  | { action: "rename"; to: string }
  | { action: "missing" }
  | { action: "duplicate" };

/** Decides an explicit developer rename. It does not merge two existing names. */
export function planDeveloperRename(
  currentName: string,
  nextName: string,
  existingNames: string[],
): DeveloperRenamePlan {
  const current = normalizeDeveloperName(currentName);
  const next = normalizeDeveloperName(nextName);
  if (!current || !next) return { action: "missing" };
  const currentKey = developerKey(current);
  const nextKey = developerKey(next);
  const keys = new Set(existingNames.map(developerKey).filter(Boolean));
  if (!keys.has(currentKey)) return { action: "missing" };
  if (currentKey !== nextKey && keys.has(nextKey)) return { action: "duplicate" };
  if (current === next) return { action: "unchanged" };
  return { action: "rename", to: next };
}
