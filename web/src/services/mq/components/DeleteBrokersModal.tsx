import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import Alert from "@cloudscape-design/components/alert";
import { DELETE_BROKERS_NOTE, type BrokerRef } from "@localconsole/core/mq";
import { useDeleteBrokers } from "../hooks/useBrokers.ts";

interface Props {
  brokers: BrokerRef[];
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteBrokersModal({ brokers, onDismiss, onDone }: Props) {
  const deleteBrokers = useDeleteBrokers();
  const names = brokers.map((broker) => broker.name);

  return (
    <BulkActionModal
      mutation={deleteBrokers}
      items={brokers}
      lines={names}
      noun='broker'
      done='Deleting'
      onDismiss={onDismiss}
      onDone={onDone}
    >
      <Alert type='warning'>{DELETE_BROKERS_NOTE}</Alert>
    </BulkActionModal>
  );
}
