import { STOP_TASKS_NOTE, taskIdOf } from "@localconsole/core/ecs";
import { useStopTasks } from "../hooks/useTasks.ts";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";

interface Props {
  cluster: string;
  arns: readonly string[];
  onDismiss: () => void;
  onDone: () => void;
}

export function StopTasksModal({ cluster, arns, onDismiss, onDone }: Props) {
  return (
    <BulkActionModal
      mutation={useStopTasks(cluster)}
      items={arns}
      lines={arns.map(taskIdOf)}
      noun='task'
      verb='Stop'
      done='Stopping'
      confirmText={false}
      onDismiss={onDismiss}
      onDone={onDone}
    >
      {STOP_TASKS_NOTE}
    </BulkActionModal>
  );
}
