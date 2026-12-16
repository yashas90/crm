import { callingRenderState, showsCallingList } from "@/lib/callingRenderState";

const base = {
  fetchStatus: "success" as const,
  hasData: true,
  rowCount: 3,
  isFetching: false,
  isOnline: true,
  cancelled: false,
};

describe("calling render state", () => {
  it("covers every visible state without treating a blank tree as loading", () => {
    expect(
      callingRenderState({
        ...base,
        hasData: false,
        rowCount: 0,
        fetchStatus: "pending",
        isFetching: true,
      }),
    ).toBe("INITIAL_LOADING");
    expect(callingRenderState(base)).toBe("READY");
    expect(callingRenderState({ ...base, isFetching: true })).toBe("REFRESHING");
    expect(callingRenderState({ ...base, rowCount: 0 })).toBe("EMPTY");
    expect(callingRenderState({ ...base, isOnline: false })).toBe("OFFLINE_WITH_DATA");
    expect(
      callingRenderState({
        ...base,
        fetchStatus: "error",
        hasData: false,
        rowCount: 0,
      }),
    ).toBe("RECOVERABLE_ERROR");
    expect(callingRenderState({ ...base, httpStatus: 401 })).toBe("PERMISSION_REQUIRED");
    expect(callingRenderState({ ...base, httpStatus: 403, hasData: false, rowCount: 0 })).toBe(
      "PERMISSION_REQUIRED",
    );
    expect(
      callingRenderState({
        ...base,
        fetchStatus: "error",
        hasData: false,
        cancelled: true,
        isFetching: false,
      }),
    ).toBe("INITIAL_LOADING");
  });

  it("keeps the list mounted while refreshing, offline, or ready", () => {
    expect(showsCallingList("READY")).toBe(true);
    expect(showsCallingList("REFRESHING")).toBe(true);
    expect(showsCallingList("OFFLINE_WITH_DATA")).toBe(true);
    expect(showsCallingList("INITIAL_LOADING")).toBe(false);
    expect(showsCallingList("RECOVERABLE_ERROR")).toBe(false);
    expect(showsCallingList("EMPTY")).toBe(false);
    expect(showsCallingList("PERMISSION_REQUIRED")).toBe(false);
  });

  it("does not replace a confirmed list with an older empty payload state", () => {
    const states = [];
    for (let index = 0; index < 200; index += 1) {
      states.push(
        callingRenderState({
          ...base,
          isFetching: index % 5 === 0,
          isOnline: index % 11 !== 0,
          rowCount: 3,
        }),
      );
    }
    expect(
      states.every(
        (state) => state === "READY" || state === "REFRESHING" || state === "OFFLINE_WITH_DATA",
      ),
    ).toBe(true);
    expect(states.includes("INITIAL_LOADING")).toBe(false);
    expect(states.includes("RECOVERABLE_ERROR")).toBe(false);
  });
});
