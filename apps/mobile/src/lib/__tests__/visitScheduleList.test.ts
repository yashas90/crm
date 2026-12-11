import { groupVisitsByDay, visitDayTitle } from "@/lib/visitDayGroups";
import { buildVisitOutcomePatch } from "@/lib/visitOutcomePatch";

describe("visit day list", () => {
  const today = "2026-12-11";

  it("groups open visits under each day and hides closed ones", () => {
    const rows = groupVisitsByDay(
      [
        { id: "later", visitDate: today, visitTime: "16:00:00", status: "scheduled" },
        { id: "early", visitDate: today, visitTime: "10:00:00", status: "reminder_sent" },
        { id: "next", visitDate: "2026-12-12", visitTime: "11:00:00", status: "scheduled" },
        { id: "old", visitDate: "2026-12-10", visitTime: "09:00:00", status: "scheduled" },
        { id: "done", visitDate: today, visitTime: "12:00:00", status: "completed" },
        { id: "cancelled", visitDate: "2026-12-13", visitTime: "10:00:00", status: "cancelled" },
      ],
      today,
    );

    expect(rows.map((row) => (row.kind === "day" ? row.title : row.visit.id))).toEqual([
      "Earlier · 2026-12-10",
      "old",
      "Today",
      "early",
      "later",
      "Tomorrow",
      "next",
    ]);
    expect(visitDayTitle("2026-12-20", today)).toBe("2026-12-20");
  });
});

describe("visit outcome patch", () => {
  it("marks a visit done with its project", () => {
    expect(buildVisitOutcomePatch({ action: "done", projectId: "project-1" })).toEqual({
      ok: true,
      payload: { status: "completed", projectId: "project-1" },
    });
  });

  it("requires a project before a visit can be marked done", () => {
    expect(buildVisitOutcomePatch({ action: "done", projectId: null }).ok).toBe(false);
  });

  it("moves a visit when it is rescheduled with a reason and a new slot", () => {
    expect(
      buildVisitOutcomePatch({
        action: "reschedule",
        reason: " Customer travelling ",
        visitDate: "2099-01-15",
        visitTime: "11:00",
      }),
    ).toEqual({
      ok: true,
      payload: {
        visitDate: "2099-01-15",
        visitTime: "11:00",
        outcomeNote: "Customer travelling",
      },
    });
  });

  it("rejects a reschedule without a reason or in the past", () => {
    expect(
      buildVisitOutcomePatch({
        action: "reschedule",
        reason: "  ",
        visitDate: "2099-01-15",
        visitTime: "11:00",
      }).ok,
    ).toBe(false);
    expect(
      buildVisitOutcomePatch({
        action: "reschedule",
        reason: "Moved",
        visitDate: "2020-01-01",
        visitTime: "11:00",
      }).ok,
    ).toBe(false);
  });

  it("cancels with a reason", () => {
    expect(buildVisitOutcomePatch({ action: "cancel", reason: " Not interested " })).toEqual({
      ok: true,
      payload: { status: "cancelled", outcomeNote: "Not interested" },
    });
  });
});
