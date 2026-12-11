import { dialPhoneNumber, isMaskedPhoneDisplay, normalizeTelPhone } from "@/lib/phoneActions";
import { Alert, Linking } from "react-native";

describe("normalizeTelPhone", () => {
  it("keeps full Indian mobiles", () => {
    expect(normalizeTelPhone("+919876543210")).toBe("+919876543210");
    expect(normalizeTelPhone("9876543210")).toBe("9876543210");
  });

  it("rejects masked display numbers so dialer does not get 5 digits", () => {
    expect(isMaskedPhoneDisplay("98XXXXX210")).toBe(true);
    expect(normalizeTelPhone("98XXXXX210")).toBe("");
    expect(normalizeTelPhone("98xxxxx210")).toBe("");
  });
});

describe("dialPhoneNumber", () => {
  it("opens the native dialer with tel: and does not record a call when the dialer cannot open", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("cancelled"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    await expect(dialPhoneNumber("+919800000922")).resolves.toBe(false);
    expect(openURL).toHaveBeenCalledWith("tel:+919800000922");
    expect(alert).toHaveBeenCalled();

    openURL.mockRestore();
    alert.mockRestore();
  });

  it("opens the native SIM dialer without placing the call itself", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
    await expect(dialPhoneNumber("9800000922")).resolves.toBe(true);
    expect(openURL).toHaveBeenCalledWith("tel:9800000922");
    openURL.mockRestore();
  });
});
