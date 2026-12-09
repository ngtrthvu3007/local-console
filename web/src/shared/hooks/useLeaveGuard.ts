import { useEffect } from "react";
import { type Blocker, useBlocker } from "react-router";
import { createStore } from "../store.ts";

const SKIP_LEAVE_GUARD = "skipLeaveGuard";
export const skipLeaveGuard = { state: { [SKIP_LEAVE_GUARD]: true } };

export type LeaveGuard = Pick<Blocker, "state" | "proceed" | "reset">;

const dirtyStore = createStore(false);
const pendingLeaveStore = createStore<(() => void) | null>(null);

export function confirmLeave(leave: () => void) {
  if (dirtyStore.get()) pendingLeaveStore.set(leave);
  else leave();
}

export function useLeaveGuard(dirty: boolean): LeaveGuard {
  const pendingLeave = pendingLeaveStore.use();

  useEffect(() => {
    if (!dirty) return;
    dirtyStore.set(true);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      dirtyStore.set(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      currentLocation.pathname !== nextLocation.pathname &&
      !nextLocation.state?.[SKIP_LEAVE_GUARD],
  );

  if (!pendingLeave) return blocker;

  return {
    state: "blocked",
    proceed: () => {
      pendingLeaveStore.set(null);
      pendingLeave();
    },
    reset: () => pendingLeaveStore.set(null),
  };
}
