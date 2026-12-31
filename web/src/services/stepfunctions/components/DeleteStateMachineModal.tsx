import { CONFIRM_DELETE, ConfirmModal } from "@shared/components/modal";
import { notifyOutcome } from "@shared/hooks";
import { EXECUTIONS_REMAIN_NOTE, type StateMachine } from "@localconsole/core/stepfunctions";
import { useDeleteStateMachine } from "../hooks/useStateMachines.ts";

interface Props {
  machine: StateMachine;
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteStateMachineModal({ machine: { name, arn }, onDismiss, onDone }: Props) {
  const deleteStateMachine = useDeleteStateMachine();

  const submit = () =>
    deleteStateMachine.mutate(
      arn,
      notifyOutcome({
        success: `Deleted state machine ${name}`,
        errorHeader: `Couldn't delete ${name}`,
        then: onDone,
      }),
    );

  return (
    <ConfirmModal
      visible
      header={`Delete state machine ${name}?`}
      confirmText={CONFIRM_DELETE}
      actionText='Delete'
      loading={deleteStateMachine.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      {EXECUTIONS_REMAIN_NOTE}
    </ConfirmModal>
  );
}
