import { describe, expect, it } from "vitest";
import {
  expandTeamUserIds,
  resolveCallsReportUserScope,
  resolveManagerTeamIds,
} from "./callsReportScope.js";

const manager = { id: "manager-1", role: "manager" as const };
const agent = { id: "agent-1", role: "agent" as const };
const admin = { id: "admin-1", role: "admin" as const };

const team = ["manager-1", "agent-a", "agent-b"];

describe("resolveCallsReportUserScope", () => {
  it("forces agents to their own id", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: agent,
        canViewAllReports: false,
        teamUserIds: team,
        userId: "someone-else",
      }),
    ).toEqual({ userId: undefined, userIds: ["agent-1"] });
  });

  it("scopes managers to their team when no user filter is set", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: manager,
        canViewAllReports: false,
        teamUserIds: team,
      }),
    ).toEqual({ userId: undefined, userIds: team });
  });

  it("keeps manager user filters that belong to the team", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: manager,
        canViewAllReports: false,
        teamUserIds: team,
        userIds: ["agent-a"],
      }),
    ).toEqual({ userId: undefined, userIds: ["agent-a"] });
  });

  it("rejects manager user filters outside the team", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: manager,
        canViewAllReports: false,
        teamUserIds: team,
        userIds: ["other-org-agent"],
      }),
    ).toEqual({ forbidden: "User filter is outside your team" });
  });

  it("does not restrict admins with org-wide report access", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: admin,
        canViewAllReports: true,
        teamUserIds: [],
      }),
    ).toEqual({ userId: undefined, userIds: undefined });
  });

  it("does not restrict managers when org-wide report access is granted", () => {
    expect(
      resolveCallsReportUserScope({
        viewer: manager,
        canViewAllReports: true,
        teamUserIds: [],
      }),
    ).toEqual({ userId: undefined, userIds: undefined });
  });
});

describe("expandTeamUserIds", () => {
  it("unions the selection with direct reports", () => {
    expect(expandTeamUserIds(["manager-1"], ["agent-a", "agent-b"])).toEqual([
      "manager-1",
      "agent-a",
      "agent-b",
    ]);
  });

  it("does not widen an empty reporting tree to the organization", () => {
    expect(expandTeamUserIds(["manager-1"], [])).toEqual(["manager-1"]);
  });
});

describe("resolveManagerTeamIds", () => {
  const unlinked = [
    { id: "admin-1", role: "admin", reportingToId: null, generalManagerId: null },
    { id: "manager-1", role: "manager", reportingToId: null, generalManagerId: null },
    { id: "agent-a", role: "agent", reportingToId: null, generalManagerId: null },
    { id: "agent-b", role: "agent", reportingToId: null, generalManagerId: null },
    { id: "agent-inactive", role: "agent", reportingToId: null, generalManagerId: null },
  ];

  it("includes field staff when the organization has no reporting links", () => {
    expect(resolveManagerTeamIds("manager-1", unlinked)).toEqual([
      "manager-1",
      "agent-a",
      "agent-b",
      "agent-inactive",
    ]);
  });

  it("keeps a configured reporting line and excludes other teams", () => {
    const linked = [
      { id: "manager-1", role: "manager", reportingToId: null, generalManagerId: null },
      { id: "manager-2", role: "manager", reportingToId: null, generalManagerId: null },
      { id: "agent-a", role: "agent", reportingToId: "manager-1", generalManagerId: null },
      { id: "agent-b", role: "agent", reportingToId: "manager-2", generalManagerId: null },
      { id: "agent-open", role: "agent", reportingToId: null, generalManagerId: null },
      { id: "admin-1", role: "admin", reportingToId: null, generalManagerId: null },
    ];

    expect(resolveManagerTeamIds("manager-1", linked)).toEqual(["manager-1", "agent-a"]);
    expect(resolveManagerTeamIds("manager-2", linked)).toEqual(["manager-2", "agent-b"]);
  });

  it("keeps the rest of a sole manager's staff after the first assignment", () => {
    const partial = [
      { id: "manager-1", role: "manager", reportingToId: null, generalManagerId: null },
      { id: "agent-a", role: "agent", reportingToId: "manager-1", generalManagerId: null },
      { id: "agent-b", role: "agent", reportingToId: null, generalManagerId: null },
    ];
    expect(resolveManagerTeamIds("manager-1", partial)).toEqual([
      "manager-1",
      "agent-a",
      "agent-b",
    ]);
  });

  it("includes people who list the manager as general manager", () => {
    const linked = [
      { id: "manager-1", role: "manager", reportingToId: null, generalManagerId: null },
      { id: "agent-a", role: "agent", reportingToId: null, generalManagerId: "manager-1" },
    ];

    expect(resolveManagerTeamIds("manager-1", linked)).toEqual(["manager-1", "agent-a"]);
  });
});
