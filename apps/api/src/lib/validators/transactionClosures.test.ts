import { describe, expect, it } from "vitest";
import {
  parseOptionalMoney,
  parseOptionalPercent,
  readTcfForm,
  submitErrors,
} from "./transactionClosures.js";

describe("readTcfForm product project", () => {
  it("keeps productName and projectId on the saved payload", () => {
    const form = readTcfForm({
      productName: "Nikoo",
      projectId: "project-nikoo",
    });
    expect(form.productName).toBe("Nikoo");
    expect(form.projectId).toBe("project-nikoo");
  });

  it("defaults projectId when an older draft only stored a product name", () => {
    const form = readTcfForm({ productName: "nikoo" });
    expect(form.productName).toBe("nikoo");
    expect(form.projectId).toBe("");
  });

  it("keeps a historical closure readable when contact was withheld", () => {
    const form = readTcfForm({
      client: { mobile: null, email: null, primaryApplicant: "Asha" },
      shares: [{ userId: "", employeeName: "Asha", sharePercent: "100" }],
      payment: { invoiceStatus: "legacy", netRevenue: "1,250.50" },
    });
    expect(form.client.mobile).toBe("");
    expect(form.client.primaryApplicant).toBe("Asha");
    expect(form.shares[0]?.userId).toBeNull();
    expect(form.payment.invoiceStatus).toBe("not_raised");
    expect(form.payment.netRevenue).toBe("1,250.50");
  });

  it("rejects an invalid commission and accepts grouped rupees", () => {
    expect(parseOptionalMoney("-1")).toBe("invalid");
    expect(parseOptionalMoney("abc")).toBe("invalid");
    expect(parseOptionalMoney("1,250.50")).toBe("1250.50");
    expect(parseOptionalMoney("")).toBeNull();
    expect(parseOptionalPercent("100")).toBe("100.00");
    expect(parseOptionalPercent("100.01")).toBe("invalid");
    const invalid = readTcfForm({ payment: { netRevenue: "abc" } });
    expect(submitErrors(invalid)).toContain("Net revenue must be a zero or positive number");
  });
});
