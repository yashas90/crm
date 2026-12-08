import { crmNumbersMatch } from "@/lib/crmPhoneMatch";

describe("crmNumbersMatch", () => {
  it("matches Indian 10-digit, 91, and +91 forms", () => {
    expect(crmNumbersMatch("9876543210", "919876543210")).toBe(true);
    expect(crmNumbersMatch("+91 98765 43210", "9876543210")).toBe(true);
    expect(crmNumbersMatch("91-9876543210", "+919876543210")).toBe(true);
  });

  it("does not match an international number by its last 10 digits", () => {
    expect(crmNumbersMatch("+1 415 555 2671", "4155552671")).toBe(false);
    expect(crmNumbersMatch("447911123456", "7911123456")).toBe(false);
    expect(crmNumbersMatch("+14155552671", "+14155552671")).toBe(true);
  });

  it("rejects an empty number", () => {
    expect(crmNumbersMatch("", "9876543210")).toBe(false);
    expect(crmNumbersMatch("+91", "9876543210")).toBe(false);
  });
});
