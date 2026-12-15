import { DELETE_CLUSTERS_NOTE } from "@localconsole/core/ecs";
import { useDeleteClusters } from "../hooks/useClusters.ts";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";

interface Props {
  names: readonly string[];
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteClustersModal({ names, onDismiss, onDone }: Props) {
  return (
    <BulkActionModal
      mutation={useDeleteClusters()}
      items={names}
      lines={names}
      noun='cluster'
      onDismiss={onDismiss}
      onDone={onDone}
    >
      {DELETE_CLUSTERS_NOTE}
    </BulkActionModal>
  );
}
