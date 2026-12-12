import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import { CONFIRM_DELETE, ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { isFreshLock, type StateLock } from "@localconsole/core/terraform";
import { useForceUnlock } from "../hooks/useTerraform.ts";
import { lockAgeMinutes } from "../lockAge.ts";

const FRESH_LOCK_WARNING =
  "An apply may still be running. Force unlock only if you are sure it stopped.";

interface Props {
  bucket: string;
  stateKey: string;
  lock: StateLock;
  onDismiss: () => void;
  onDone: () => void;
}

export function ForceUnlockModal({ bucket, stateKey, lock, onDismiss, onDone }: Props) {
  const forceUnlock = useForceUnlock(bucket, stateKey);

  const submit = () =>
    forceUnlock.mutate(
      lock.id,
      notifyOutcome({
        success: "Unlocked the state",
        errorHeader: "Couldn't unlock the state",
        then: onDone,
      }),
    );

  return (
    <ConfirmModal
      visible
      header='Force unlock this state?'
      confirmText={CONFIRM_DELETE}
      actionText='Force unlock'
      loading={forceUnlock.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      <Box>
        Lock ID {lock.id}, held by {lock.who} for {lock.operation}, {lockAgeMinutes(lock)} min ago.
        Unlocking while a run is still active can corrupt the state.
      </Box>
      {isFreshLock(lock.created, new Date()) && <Alert type='warning'>{FRESH_LOCK_WARNING}</Alert>}
    </ConfirmModal>
  );
}
