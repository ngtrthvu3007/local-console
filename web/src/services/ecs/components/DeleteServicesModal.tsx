import { useDeleteServices } from "../hooks/useServices.ts";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";

interface Props {
  cluster: string;
  names: readonly string[];
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteServicesModal({ cluster, names, onDismiss, onDone }: Props) {
  return (
    <BulkActionModal
      mutation={useDeleteServices(cluster)}
      items={names}
      lines={names}
      noun='service'
      onDismiss={onDismiss}
      onDone={onDone}
    >
      Floci stops the running tasks of these services.
    </BulkActionModal>
  );
}
