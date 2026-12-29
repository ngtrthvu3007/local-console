import Alert from "@cloudscape-design/components/alert";
import { BulkActionModal } from "@shared/components/modal";
import { useDeleteVectorBuckets } from "../hooks/useVectorBuckets.ts";

interface Props {
  buckets: readonly string[];
  onDismiss: () => void;
  onDone: () => void;
}

export function DeleteBucketsModal({ buckets, onDismiss, onDone }: Props) {
  return (
    <BulkActionModal
      mutation={useDeleteVectorBuckets()}
      items={buckets}
      lines={buckets}
      noun='vector bucket'
      onDismiss={onDismiss}
      onDone={onDone}
    >
      <Alert type='warning'>
        Every index and vector in these buckets is deleted first. This can&apos;t be undone.
      </Alert>
    </BulkActionModal>
  );
}
