import { describe, expect, it } from "vitest";
import {
  type HierarchyMember,
  resolveReportingScope,
  validateReportingAssignment,
} from "./orgHierarchy.js";

const admin: HierarchyMember = {
  id: "admin",
  role: "admin",
  isActive: true,
  reportingToId: null,
  generalManagerId: null,
};

function manager(id: string, reportingToId: string | null = null): HierarchyMember {
  return { id, role: "manager", isActive: true, reportingToId, generalManagerId: null };
}

function agent(id: string, reportingToId: string | null = null, isActive = true): HierarchyMember {
  return { id, role: "agent", isActive, reportingToId, generalManagerId: null };
}

const sole = [
  admin,
  manager("aditya"),
  agent("a1"),
  agent("a2"),
  agent("a3"),
  agent("idle", null, false),
];

describe("resolveReportingScope", () => {
  it("keeps the only manager on all field staff until the hierarchy is activated", () => {
    const scope = resolveReportingScope({
      viewerId: "aditya",
      viewerRole: "manager",
      members: sole,
    });
    expect(scope.userIds).toEqual(["aditya", "a1", "a2", "a3", "idle"]);
    expect(scope.seesUnassignedEmployees).toBe(true);
    expect(scope.userIds).not.toContain("admin");
  });

  it("does not drop the rest of the team when the first relationship is saved", () => {
    const members = sole.map((member) =>
      member.id === "a1" ? { ...member, reportingToId: "aditya" } : member,
    );
    const scope = resolveReportingScope({
      viewerId: "aditya",
      viewerRole: "manager",
      members,
    });
    expect(scope.userIds).toEqual(["aditya", "a1", "a2", "a3", "idle"]);
  });

  it("does not show unassigned employees to a second manager", () => {
    const members = [
      admin,
      manager("aditya"),
      manager("meera", "admin"),
      agent("a1", "aditya"),
      agent("m1", "meera"),
      agent("open"),
    ];
    const meera = resolveReportingScope({
      viewerId: "meera",
      viewerRole: "manager",
      members,
      settings: { mode: "legacy_single_manager", legacyManagerId: "aditya" },
    });
    expect(meera.userIds).toEqual(["meera", "m1"]);
    expect(meera.seesUnassignedEmployees).toBe(false);

    const aditya = resolveReportingScope({
      viewerId: "aditya",
      viewerRole: "manager",
      members,
      settings: { mode: "legacy_single_manager", legacyManagerId: "aditya" },
    });
    expect(aditya.userIds).toEqual(["aditya", "a1", "open"]);
    expect(aditya.userIds).not.toContain("m1");
    expect(aditya.userIds).not.toContain("meera");
  });

  it("limits every manager to explicit reports after activation", () => {
    const members = [
      admin,
      manager("aditya"),
      manager("meera"),
      manager("ravi"),
      agent("a1", "aditya"),
      agent("m1", "meera"),
      agent("r1", "ravi"),
      agent("open"),
      agent("former", "aditya", false),
    ];
    const settings = { mode: "explicit" as const, legacyManagerId: "aditya" };
    expect(
      resolveReportingScope({ viewerId: "aditya", viewerRole: "manager", members, settings })
        .userIds,
    ).toEqual(["aditya", "a1", "former"]);
    expect(
      resolveReportingScope({ viewerId: "meera", viewerRole: "manager", members, settings })
        .userIds,
    ).toEqual(["meera", "m1"]);
    expect(
      resolveReportingScope({ viewerId: "ravi", viewerRole: "manager", members, settings }).userIds,
    ).toEqual(["ravi", "r1"]);
    const org = resolveReportingScope({
      viewerId: "admin",
      viewerRole: "admin",
      members,
      settings,
    });
    expect(org.userIds).toContain("open");
    expect(org.seesUnassignedEmployees).toBe(true);
    expect(
      resolveReportingScope({ viewerId: "a1", viewerRole: "agent", members, settings }).userIds,
    ).toEqual(["a1"]);
  });

  it("counts a general manager link as the same team", () => {
    const members = [admin, manager("aditya"), agent("a1")];
    members[2] = { ...members[2]!, generalManagerId: "aditya" };
    const scope = resolveReportingScope({
      viewerId: "aditya",
      viewerRole: "manager",
      members,
      settings: { mode: "explicit", legacyManagerId: null },
    });
    expect(scope.userIds).toEqual(["aditya", "a1"]);
  });
});

describe("validateReportingAssignment", () => {
  const members: HierarchyMember[] = [
    admin,
    manager("aditya", "admin"),
    manager("meera", "admin"),
    { ...manager("closed", "admin"), isActive: false },
    agent("a1", "aditya"),
    agent("open"),
  ];

  it("allows an employee to move to an active manager", () => {
    expect(validateReportingAssignment(members, "open", "meera")).toBeNull();
    expect(validateReportingAssignment(members, "a1", null)).toBeNull();
  });

  it("rejects self reporting, cycles, inactive managers, and the wrong role", () => {
    expect(validateReportingAssignment(members, "a1", "a1")).toMatch(/themselves/);
    expect(validateReportingAssignment(members, "meera", "aditya")).toMatch(/admin/);
    expect(validateReportingAssignment(members, "open", "closed")).toMatch(/inactive/);
    expect(validateReportingAssignment(members, "open", "admin")).toMatch(/manager/);
    expect(validateReportingAssignment(members, "admin", "aditya")).toMatch(/admin/);
    const loop = members.map((member) =>
      member.id === "aditya" ? { ...member, reportingToId: "a1" } : member,
    );
    expect(validateReportingAssignment(loop, "a1", "aditya")).toMatch(/circular/);
  });
});
