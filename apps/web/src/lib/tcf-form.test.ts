import { describe, expect, it } from "vitest";
import {
  TCF_REFRESH_QUERY_KEYS,
  UNMATCHED_PRODUCT_VALUE,
  asTcfForm,
  closureSubmitErrors,
  emptyTcfForm,
  grossDeveloperCommission,
  resolveTcfProduct,
  tcfProductSelectValue,
} from "./tcf-form";

const projects = [
  { id: "project-nikoo", name: "Nikoo" },
  { id: "project-other", name: "Other Homes" },
];

describe("tcf product project mapping", () => {
  it("keeps productName and projectId when a TCF is loaded", () => {
    const form = asTcfForm({
      productName: "Nikoo",
      projectId: "project-nikoo",
      client: { primaryApplicant: "Asha" },
    });
    expect(form.productName).toBe("Nikoo");
    expect(form.projectId).toBe("project-nikoo");
    expect(form.client.primaryApplicant).toBe("Asha");
    expect(form.segment).toBe("Primary");
  });

  it("keeps an unmatched product name so older drafts stay visible", () => {
    const form = asTcfForm({ productName: "nikoo" });
    expect(form.productName).toBe("nikoo");
    expect(form.projectId).toBe("");
    expect(emptyTcfForm().projectId).toBe("");
  });

  it("maps a selected project onto both payload fields", () => {
    expect(resolveTcfProduct({ productName: "", projectId: "project-nikoo" }, projects)).toEqual({
      productName: "Nikoo",
      projectId: "project-nikoo",
    });
    expect(resolveTcfProduct({ productName: "nikoo", projectId: "" }, projects)).toEqual({
      productName: "Nikoo",
      projectId: "project-nikoo",
    });
  });

  it("leaves a stored name in place when no project matches", () => {
    expect(
      resolveTcfProduct({ productName: "Legacy tower", projectId: "missing" }, projects),
    ).toEqual({
      productName: "Legacy tower",
      projectId: "missing",
    });
    expect(
      tcfProductSelectValue({ productName: "Legacy tower", projectId: "missing" }, projects, true),
    ).toBe(UNMATCHED_PRODUCT_VALUE);
    expect(
      tcfProductSelectValue({ productName: "Nikoo", projectId: "project-nikoo" }, projects, true),
    ).toBe("project-nikoo");
  });

  it("shows gross commission without treating it as net revenue", () => {
    expect(grossDeveloperCommission("1000000", "2.5")).toBe("25000.00");
    expect(grossDeveloperCommission("10,00,000", "2.50%")).toBe("25000.00");
    expect(grossDeveloperCommission("nope", "2")).toBeNull();
    const form = emptyTcfForm();
    form.payment.developerCommissionPercent = "2.5";
    form.property.grossValue = "1000000";
    form.payment.netRevenue = "20000";
    expect(form.payment.netRevenue).toBe("20000");
  });

  it("keeps entered values and lists the missing fields", () => {
    const form = emptyTcfForm();
    form.client.primaryApplicant = "Asha";
    const errors = closureSubmitErrors(form);
    expect(errors).toContain("Client mobile is required");
    expect(form.client.primaryApplicant).toBe("Asha");
    expect(TCF_REFRESH_QUERY_KEYS.map((key) => key[0])).toEqual(
      expect.arrayContaining([
        "transaction-closures",
        "dashboard",
        "reports",
        "incentive-me",
        "appraisal",
        "sales-bookings",
      ]),
    );
  });
});
