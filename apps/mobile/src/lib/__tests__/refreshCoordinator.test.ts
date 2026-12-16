import { resetRefreshCyclesForTests, runRefreshCycle } from "@/lib/refreshCoordinator";

describe("refresh coordinator", () => {
  afterEach(() => {
    resetRefreshCyclesForTests();
  });

  it("joins a second trigger to the cycle already running", async () => {
    let release: () => void = () => undefined;
    const work = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          release = () => resolve("done");
        }),
    );
    const first = runRefreshCycle("today", work);
    const second = runRefreshCycle("today", work);
    await Promise.resolve();
    expect(work).toHaveBeenCalledTimes(1);
    release();
    await expect(first).resolves.toBe("done");
    await expect(second).resolves.toBe("done");
    await expect(runRefreshCycle("today", async () => "next")).resolves.toBe("next");
    expect(work).toHaveBeenCalledTimes(1);
  });
});
