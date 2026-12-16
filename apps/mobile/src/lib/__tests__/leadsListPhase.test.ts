import { leadsListPhase } from "@/lib/leadsListPhase";

describe("leads list phase", () => {
  it("keeps a disabled query on loading until the deadline, then an error", () => {
    expect(
      leadsListPhase({
        hasData: false,
        isError: false,
        isFetching: false,
        isPending: true,
        stalled: false,
      }),
    ).toBe("loading");
    expect(
      leadsListPhase({
        hasData: false,
        isError: false,
        isFetching: false,
        isPending: true,
        stalled: true,
      }),
    ).toBe("error");
  });

  it("shows an empty list only after a successful read with no rows", () => {
    expect(
      leadsListPhase({
        hasData: false,
        isError: false,
        isFetching: false,
        isPending: false,
        stalled: false,
      }),
    ).toBe("empty");
  });

  it("keeps loaded rows on screen while a later read fails", () => {
    expect(
      leadsListPhase({
        hasData: true,
        isError: true,
        isFetching: false,
        isPending: false,
        stalled: true,
      }),
    ).toBe("ready");
  });
});
