import { describe, expect, it } from "vitest";
import { createSiteVisitSchema } from "./siteVisits.js";

const leadId = "11111111-1111-4111-8111-111111111111";
const projectId = "22222222-2222-4222-8222-222222222222";

describe("site visit scheduling input", () => {
  it("accepts project, date, and time without location, address, or GPS", () => {
    const parsed = createSiteVisitSchema.parse({
      leadId,
      projectId,
      visitDate: "2026-12-12",
      visitTime: "10:00",
    });
    expect(parsed.projectId).toBe(projectId);
    expect(parsed.visitDate).toBe("2026-12-12");
    expect(parsed.visitTime).toBe("10:00");
    expect(parsed.propertyAddress).toBeUndefined();
    expect(parsed.meetingLocation).toBeUndefined();
    expect(parsed.propertyLat).toBeUndefined();
    expect(parsed.propertyLng).toBeUndefined();
    expect(parsed.duration).toBeUndefined();
  });
});
