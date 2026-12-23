import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { CONFIRM_DELETE, ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useBucketHasObjects, useDeleteBucket, useEmptyBucket } from "../hooks/useBuckets.ts";

interface Props {
  bucket: string;
  visible: boolean;
  onDismiss: () => void;
}

export function DeleteBucketModal({
  bucket,
  visible,
  onDismiss,
  onDone,
}: Props & { onDone: () => void }) {
  const hasObjects = useBucketHasObjects(bucket, visible);
  const deleteBucket = useDeleteBucket();
  const emptyFirst = hasObjects.data === true;

  const submit = () =>
    deleteBucket.mutate(
      { bucket, emptyFirst },
      notifyOutcome({
        success: `Deleted bucket ${bucket}`,
        errorHeader: `Couldn't delete ${bucket}`,
        then: onDone,
      }),
    );

  const notEmptyWarning = (
    <Alert type='warning' header='This bucket is not empty'>
      Every object and every version in it will be permanently deleted first. This can't be undone.
    </Alert>
  );
  const emptyNotice = <Box>The bucket is empty. Deleting it can't be undone.</Box>;
  const body = hasObjects.isLoading ? (
    <StatusIndicator type='loading'>Checking for objects</StatusIndicator>
  ) : emptyFirst ? (
    notEmptyWarning
  ) : (
    emptyNotice
  );

  return (
    <ConfirmModal
      visible={visible}
      header={`Delete bucket ${bucket}?`}
      confirmText={CONFIRM_DELETE}
      actionText={emptyFirst ? "Empty and delete" : "Delete bucket"}
      loading={deleteBucket.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      {body}
    </ConfirmModal>
  );
}

export function EmptyBucketModal({ bucket, visible, onDismiss }: Props) {
  const emptyBucket = useEmptyBucket();

  const submit = () =>
    emptyBucket.mutate(
      bucket,
      notifyOutcome({
        success: (deleted: number) => `Emptied ${bucket}: deleted ${deleted} objects and versions`,
        errorHeader: `Couldn't empty ${bucket}`,
        then: onDismiss,
      }),
    );

  return (
    <ConfirmModal
      visible={visible}
      header={`Empty bucket ${bucket}?`}
      confirmText={CONFIRM_DELETE}
      actionText='Empty'
      loading={emptyBucket.isPending}
      onConfirm={submit}
      onDismiss={onDismiss}
    >
      <Alert type='warning'>
        Deletes every object, version and delete marker. This can't be undone.
      </Alert>
    </ConfirmModal>
  );
}
