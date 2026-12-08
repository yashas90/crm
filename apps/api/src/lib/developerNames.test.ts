import { describe, expect, it } from "vitest";
import type { AuthUser } from "../middleware/auth.js";
import { planDeveloperRename } from "./developerNames.js";
import { canManageProjects, canViewProjects } from "./permissions.js";
import { createProjectSchema, listProjectsQuerySchema } from "./validators/projects.js";

describe("developer names", () => {
  const existing = ["Skyline Developers", "Green Park Infra"];

  it("renames one developer without merging another", () => {
    expect(planDeveloperRename("Skyline Developers", "Skyline Homes", existing)).toEqual({
      action: "rename",
      to: "Skyline Homes",
    });
  });

  it("rejects a name that already belongs to another developer", () => {
    expect(planDeveloperRename("Skyline Developers", "green park infra", existing).action).toBe(
      "duplicate",
    );
  });

  it("allows a case change and ignores a missing developer", () => {
    expect(planDeveloperRename("Skyline Developers", "skyline developers", existing)).toEqual({
      action: "rename",
      to: "skyline developers",
    });
    expect(planDeveloperRename("Missing", "Other", existing).action).toBe("missing");
    expect(planDeveloperRename("Skyline Developers", "Skyline Developers", existing).action).toBe(
      "unchanged",
    );
  });
});

describe("project list query", () => {
  it("accepts a developer filter and a shared search", () => {
    const query = listProjectsQuerySchema.parse({
      search: "park",
      developer: "Green Park Infra",
    });
    expect(query.search).toBe("park");
    expect(query.developer).toBe("Green Park Infra");
  });
});

describe("simple project create", () => {
  it("accepts developer, name, and the existing residential type", () => {
    const parsed = createProjectSchema.parse({
      name: "Lake View",
      builderName: "Skyline Developers",
      projectType: "residential",
      availability: true,
    });
    expect(parsed).toMatchObject({
      name: "Lake View",
      builderName: "Skyline Developers",
      projectType: "residential",
      availability: true,
    });
    expect(parsed.status).toBeUndefined();
  });

  it("still requires a project type instead of inventing one", () => {
    expect(
      createProjectSchema.safeParse({ name: "Lake View", builderName: "Skyline Developers" })
        .success,
    ).toBe(false);
  });
});

describe("project authorization", () => {
  const person = (role: AuthUser["role"]): AuthUser => ({
    id: "00000000-0000-0000-0000-000000000001",
    role,
    email: "user@example.com",
    name: "User",
    orgId: "00000000-0000-0000-0000-0000000000aa",
    isFirstLogin: false,
  });

  it("lets a sales executive view projects and blocks project edits", () => {
    expect(canViewProjects(person("agent"))).toBe(true);
    expect(canManageProjects(person("agent"))).toBe(false);
    expect(canManageProjects(person("manager"))).toBe(true);
    expect(canManageProjects(person("admin"))).toBe(true);
  });
});
