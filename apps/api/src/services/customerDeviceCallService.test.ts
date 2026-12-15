import { indianMobileKey, outgoingConnectionRate } from "@propninja/types/call-metrics";
import { describe, expect, it } from "vitest";
import {
  planCustomerDeviceAssociation,
  planCustomerDeviceCall,
} from "./customerDeviceCallService.js";

describe("indian customer number matching", () => {
  it("accepts 10 digits, a leading zero, 91, +91, and spaces", () => {
    expect(indianMobileKey("9876543210")).toBe("9876543210");
    expect(indianMobileKey("09876543210")).toBe("9876543210");
    expect(indianMobileKey("919876543210")).toBe("9876543210");
    expect(indianMobileKey("+91 98765 43210")).toBe("9876543210");
  });

  it("does not match a foreign number by its last 10 digits", () => {
    expect(indianMobileKey("+1 415 987 6543")).toBeNull();
    expect(indianMobileKey("14159876543")).toBeNull();
  });
});

describe("customer device call plan", () => {
  it("keeps a zero-duration outgoing row and rejects an unmatched number", () => {
    expect(
      planCustomerDeviceCall({
        phoneKey: "9876543210",
        callType: 2,
        durationSeconds: 0,
        matchCount: 1,
        assignedToActor: true,
      }).accept,
    ).toBe(true);
    expect(
      planCustomerDeviceCall({
        phoneKey: "9876543210",
        callType: 1,
        durationSeconds: 12,
        matchCount: 2,
        assignedToActor: true,
      }).accept,
    ).toBe(false);
  });

  it("classifies incoming, missed, and rejected types", () => {
    expect(
      planCustomerDeviceCall({
        phoneKey: "9876543210",
        callType: 101,
        durationSeconds: 8,
        matchCount: 1,
        assignedToActor: true,
      }),
    ).toEqual({ accept: true, callTypeName: "INCOMING" });
    expect(
      planCustomerDeviceCall({
        phoneKey: "9876543210",
        callType: 3,
        durationSeconds: 0,
        matchCount: 1,
        assignedToActor: true,
      }),
    ).toEqual({ accept: true, callTypeName: "MISSED" });
    expect(
      planCustomerDeviceCall({
        phoneKey: "9876543210",
        callType: 5,
        durationSeconds: 0,
        matchCount: 1,
        assignedToActor: true,
      }),
    ).toEqual({ accept: true, callTypeName: "REJECTED" });
  });

  it("keeps an allocated Data Centre number and refuses an ambiguous pair", () => {
    expect(
      planCustomerDeviceAssociation({
        phoneKey: "9876543210",
        callType: 2,
        durationSeconds: 0,
        leadMatchCount: 0,
        leadAssignedToActor: false,
        dataMatchCount: 1,
        dataAllocatedToActor: true,
      }),
    ).toEqual({ accept: true, callTypeName: "OUTGOING", desk: "data_centre" });
    expect(
      planCustomerDeviceAssociation({
        phoneKey: "9876543210",
        callType: 100,
        durationSeconds: 2,
        leadMatchCount: 1,
        leadAssignedToActor: true,
        dataMatchCount: 1,
        dataAllocatedToActor: true,
      }),
    ).toEqual({ accept: true, callTypeName: "OUTGOING", desk: "ambiguous" });
    expect(
      planCustomerDeviceAssociation({
        phoneKey: "9876543210",
        callType: 2,
        durationSeconds: 4,
        leadMatchCount: 2,
        leadAssignedToActor: true,
        dataMatchCount: 0,
        dataAllocatedToActor: false,
      }).accept,
    ).toBe(false);
  });

  it("does not treat one or two seconds as a connection rate of answered calls", () => {
    expect(outgoingConnectionRate(1, 4)).toBe(25);
    expect(outgoingConnectionRate(0, 0)).toBeNull();
  });
});
