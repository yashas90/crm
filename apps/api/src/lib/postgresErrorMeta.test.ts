import { describe, expect, it } from "vitest";
import {
  extractPostgresErrorMeta,
  extractPostgresErrorMetaFromChain,
  sanitizeDiagnosticMessage,
} from "./postgresErrorMeta.js";

describe("extractPostgresErrorMeta", () => {
  it("extracts safe postgres.js-style fields", () => {
    expect(
      extractPostgresErrorMeta({
        code: "42703",
        column_name: "confirmed_by_client",
        table_name: "site_visits",
        severity: "ERROR",
        detail: "secret row contents",
        query: "SELECT * FROM site_visits",
      }),
    ).toEqual({
      code: "42703",
      column: "confirmed_by_client",
      table: "site_visits",
      severity: "ERROR",
    });
  });

  it("extracts node-postgres-style constraint fields", () => {
    expect(
      extractPostgresErrorMeta({
        code: "23505",
        constraint: "leads_phone_unique",
        table: "leads",
      }),
    ).toEqual({
      code: "23505",
      constraint: "leads_phone_unique",
      table: "leads",
    });
  });

  it("reads the driver fields from a wrapped cause", () => {
    const cause = { code: "23505", constraint: "leads_org_lead_code_uidx" };
    const wrapped = new Error("Failed query: insert");
    (wrapped as Error & { cause?: unknown }).cause = cause;
    expect(extractPostgresErrorMetaFromChain(wrapped)).toEqual({
      code: "23505",
      constraint: "leads_org_lead_code_uidx",
    });
  });

  it("redacts tokens and full phone numbers from stored diagnostics", () => {
    const stored = sanitizeDiagnosticMessage(
      "Failed query: insert phone 9876543210 access_token=EAABsecretToken123 Bearer abc.def",
    );
    expect(stored).not.toContain("9876543210");
    expect(stored).not.toContain("EAABsecretToken123");
    expect(stored).not.toContain("abc.def");
    expect(stored).toContain("[redacted-phone]");
    expect(stored).toContain("access_token=[redacted]");
  });

  it("ignores generic errors and non-SQLSTATE codes", () => {
    expect(extractPostgresErrorMeta(new Error("boom"))).toBeUndefined();
    expect(extractPostgresErrorMeta({ code: "ENOENT" })).toBeUndefined();
    expect(extractPostgresErrorMeta(null)).toBeUndefined();
  });
});
