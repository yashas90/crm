import { stableLazyScreen } from "@/navigation/lazyScreen";
import { act, render, screen } from "@testing-library/react-native";
import { type ReactElement, lazy, useEffect } from "react";
import { Text, View } from "react-native";

it("keeps the shell mounted while one screen is still loading", async () => {
  let finish: (component: { default: () => ReactElement }) => void = () => undefined;
  const Pending = lazy(
    () =>
      new Promise<{ default: () => ReactElement }>((resolve) => {
        finish = resolve;
      }),
  );
  const Stable = stableLazyScreen(Pending, "Pending");
  let mounts = 0;
  function Shell() {
    useEffect(() => {
      mounts += 1;
    }, []);
    return (
      <View>
        <Text testID="app-shell">Shell</Text>
        <Stable />
      </View>
    );
  }

  render(<Shell />);
  expect(screen.getByTestId("app-shell")).toBeTruthy();
  expect(screen.getByTestId("screen-fallback")).toBeTruthy();
  expect(screen.queryByTestId("screen-error")).toBeNull();

  await act(async () => {
    finish({
      default: () => <Text>Contacts</Text>,
    });
  });
  expect(screen.getByText("Contacts")).toBeTruthy();
  expect(screen.getByTestId("app-shell")).toBeTruthy();
  expect(mounts).toBe(1);
});

it("shows Retry instead of a blank screen when a screen throws", () => {
  function Boom(): ReactElement {
    throw new Error("render failed");
  }
  const Guarded = stableLazyScreen(Boom, "Boom");
  render(
    <View>
      <Text testID="app-shell">Shell</Text>
      <Guarded />
    </View>,
  );
  expect(screen.getByTestId("screen-error")).toBeTruthy();
  expect(screen.getByTestId("app-shell")).toBeTruthy();
});
