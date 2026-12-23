import type { ReactNode } from "react";
import type { LeaveGuard } from "../../hooks/useLeaveGuard.ts";
import { ConfirmModal } from "./ConfirmModal.tsx";

export function LeaveModal({ blocker, children }: { blocker: LeaveGuard; children: ReactNode }) {
  return (
    <ConfirmModal
      visible={blocker.state === "blocked"}
      header='Leave this page?'
      actionText='Leave'
      onConfirm={() => blocker.proceed?.()}
      onDismiss={() => blocker.reset?.()}
    >
      {children}
    </ConfirmModal>
  );
}
