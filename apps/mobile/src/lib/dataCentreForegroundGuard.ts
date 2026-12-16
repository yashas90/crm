/**
 * While a Data Centre call or outcome sheet is open, permission re-checks must not
 * unmount the signed-in app. A dialler return can fail a flaky call-log read.
 */
let retainedScreens = 0;

export function retainDataCentreScreen(): () => void {
  retainedScreens += 1;
  return () => {
    retainedScreens = Math.max(0, retainedScreens - 1);
  };
}

export function dataCentreScreenRetained(): boolean {
  return retainedScreens > 0;
}

export function resetDataCentreForegroundGuardForTests() {
  retainedScreens = 0;
}
