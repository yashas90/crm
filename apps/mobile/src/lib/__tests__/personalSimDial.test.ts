import { openPersonalSimSession } from "@/lib/personalSimDial";
import { Platform } from "react-native";

jest.mock("@/lib/locationTracking", () => ({
  registerTrackingDevice: jest.fn(),
}));

jest.mock("@/hooks/use-calls", () => ({
  createPersonalSimSession: jest.fn(),
}));

describe("openPersonalSimSession", () => {
  it("does not create Android evidence on iOS", async () => {
    Platform.OS = "ios";
    await expect(openPersonalSimSession("lead-1", "9876543210")).resolves.toBeNull();
  });
});
