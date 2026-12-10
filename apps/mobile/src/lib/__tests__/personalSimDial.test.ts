import { createPersonalSimSession } from "@/hooks/use-calls";
import { resolveDialablePhone } from "@/lib/leadDialPhone";
import { registerTrackingDevice } from "@/lib/locationTracking";
import { openPersonalSimSession, preparePersonalSimDial } from "@/lib/personalSimDial";
import { Platform } from "react-native";

jest.mock("@/lib/locationTracking", () => ({
  registerTrackingDevice: jest.fn(),
}));

jest.mock("@/hooks/use-calls", () => ({
  createPersonalSimSession: jest.fn(),
}));

jest.mock("@/lib/leadDialPhone", () => ({
  resolveDialablePhone: jest.fn(),
}));

describe("openPersonalSimSession", () => {
  it("does not create Android evidence on iOS", async () => {
    Platform.OS = "ios";
    await expect(openPersonalSimSession("lead-1", "9876543210")).resolves.toBeNull();
  });
});

describe("preparePersonalSimDial", () => {
  it("opens the session with the resolved number, not the masked display", async () => {
    Platform.OS = "android";
    jest.mocked(resolveDialablePhone).mockResolvedValue("+919800000922");
    jest.mocked(registerTrackingDevice).mockResolvedValue({
      id: "11111111-1111-1111-1111-111111111111",
      installationId: "install-1",
    });
    jest.mocked(createPersonalSimSession).mockResolvedValue({
      sessionId: "session-1",
      destinationDigits: "9800000922",
    });

    const prepared = await preparePersonalSimDial({
      leadId: "lead-1",
      phone: "91XXXXXXX922",
    });

    expect(prepared).toEqual({ phone: "+919800000922", sessionId: "session-1" });
    expect(createPersonalSimSession).toHaveBeenCalledWith(
      expect.objectContaining({ destination: "+919800000922" }),
    );
    expect(JSON.stringify(jest.mocked(createPersonalSimSession).mock.calls)).not.toContain("X");
  });
});
