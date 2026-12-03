import { describe, expect, it } from "vitest";
import { sanitizeMeta } from "./logger.js";

describe("logger sanitizeMeta", () => {
  it("redacts sensitive keys", () => {
    const sanitized = sanitizeMeta({
      phone: "+919999999999",
      phoneNumber: "9999999999",
      token: "super-secret",
      email: "a@b.com",
      leadId: "abc",
    });
    expect(sanitized.phone).toBe("[REDACTED]");
    expect(sanitized.phoneNumber).toBe("[REDACTED]");
    expect(sanitized.token).toBe("[REDACTED]");
    expect(sanitized.email).toBe("[REDACTED]");
    expect(sanitized.leadId).toBe("abc");
  });
});
