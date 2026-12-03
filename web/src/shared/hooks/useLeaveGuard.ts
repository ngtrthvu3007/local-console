import { useEffect } from "react";
import { useBlocker } from "react-router";

const SKIP_LEAVE_GUARD = "skipLeaveGuard";
export const skipLeaveGuard = { state: { [SKIP_LEAVE_GUARD]: true } };

export function useLeaveGuard(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname !== nextLocation.pathname &&
      !nextLocation.state?.[SKIP_LEAVE_GUARD],
  );
}
