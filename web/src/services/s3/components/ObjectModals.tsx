import { Controller } from "react-hook-form";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import { BulkActionModal } from "@shared/components/BulkActionModal.tsx";
import { CONFIRM_PERMANENT_DELETE } from "@shared/components/ConfirmModal.tsx";
import { FormInput, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { KeyValueEditor } from "@shared/components/KeyValueEditor.tsx";
import { TagsModal } from "@shared/components/TagsModal.tsx";
import { pluralize } from "@localconsole/core/shared";
import { notifyBulkOutcome, notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  type ObjectRow,
  asFolderKey,
  bucketOptions,
  fileNameOf,
  s3Uri,
  withoutTrailingDelimiter,
  createFolderSchema,
  metadataSchema,
  renameSchema,
  transferSchema,
} from "@localconsole/core/s3";
import { useBuckets } from "../hooks/useBuckets.ts";
import {
  useEditMetadata,
  useHeadObject,
  useObjectTags,
  usePutObjectTags,
} from "../hooks/useObject.ts";
import { useCreateFolder, useDeleteObjects, useTransfer } from "../hooks/useObjects.ts";

// Các modal ở đây chỉ mount khi mở, nên không nhận `visible`
interface ModalProps {
  bucket: string;
  onDismiss: () => void;
}

interface BulkModalProps extends ModalProps {
  onDone: () => void; // gọi khi thành công, thay cho onDismiss (vd: đóng modal và bỏ chọn)
}

export function CreateFolderModal({ bucket, prefix, onDismiss }: ModalProps & { prefix: string }) {
  const createFolder = useCreateFolder(bucket);
  const form = useZodForm(createFolderSchema, { name: "" });

  const submit = form.handleSubmit(({ name }) =>
    createFolder.mutate(
      prefix + name,
      notifyOutcome({
        success: `Created folder ${asFolderKey(name)}`,
        errorHeader: "Couldn't create folder",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Create folder'
      actionText='Create folder'
      loading={createFolder.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='name'
        label='Folder name'
        description={`Created in ${s3Uri(bucket, prefix)}`}
        autoFocus
      />
    </FormModal>
  );
}

export function DeleteObjectsModal({
  bucket,
  rows,
  versioned,
  onDismiss,
  onDone,
}: BulkModalProps & { rows: ObjectRow[]; versioned: boolean }) {
  const deleteRows = useDeleteObjects(bucket);
  // Xóa version cụ thể, hoặc bucket không có versioning, thì không khôi phục được
  const permanent = rows.some((row) => row.versionId) || !versioned;

  return (
    <BulkActionModal
      mutation={deleteRows}
      items={rows}
      lines={rows.map((row) => (
        <>
          {row.key}
          {row.versionId && <Box variant='small'> version {row.versionId}</Box>}
        </>
      ))}
      noun='object'
      header={`Delete ${pluralize(rows.length, "item")}?`}
      confirmText={permanent ? CONFIRM_PERMANENT_DELETE : undefined}
      onDismiss={onDismiss}
      onDone={onDone}
    >
      {rows.some((row) => row.isFolder) && (
        <Alert>Folders are deleted together with everything inside them.</Alert>
      )}
      {permanent ? (
        <Alert type='warning'>This can't be undone.</Alert>
      ) : (
        <Alert>
          Versioning is on: S3 adds a delete marker, and you can restore the objects from "Show
          versions".
        </Alert>
      )}
    </BulkActionModal>
  );
}

export function TransferModal({
  bucket,
  prefix,
  rows,
  move,
  onDismiss,
  onDone,
}: BulkModalProps & { prefix: string; rows: ObjectRow[]; move: boolean }) {
  const buckets = useBuckets();
  const transfer = useTransfer(bucket);
  const form = useZodForm(transferSchema(bucket, prefix), {
    destinationBucket: bucket,
    destinationFolder: prefix,
  });

  const verb = move ? "Move" : "Copy";
  const pastTense = move ? "Moved" : "Copied";

  const submit = form.handleSubmit(({ destinationBucket, destinationFolder }) => {
    const destinationPrefix = destinationFolder ? asFolderKey(destinationFolder) : "";
    const destination = s3Uri(destinationBucket, destinationPrefix);
    transfer.mutate(
      { rows, sourcePrefix: prefix, destinationBucket, destinationPrefix, move },
      notifyBulkOutcome({
        success: (result) => `${pastTense} ${pluralize(result.count, "object")} to ${destination}`,
        errorHeader: `Couldn't ${verb.toLowerCase()}`,
        then: onDone,
      }),
    );
  });

  return (
    <FormModal
      header={`${verb} ${pluralize(rows.length, "item")}`}
      actionText={verb}
      loading={transfer.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect
        control={form.control}
        name='destinationBucket'
        label='Destination bucket'
        options={bucketOptions(buckets.data)}
      />
      <FormInput
        control={form.control}
        name='destinationFolder'
        label='Destination folder'
        description='Leave empty for the bucket root.'
        placeholder='images/2026/'
      />
      {rows.some((row) => row.isFolder) && (
        <Alert>Folders are {pastTense.toLowerCase()} with everything inside them.</Alert>
      )}
    </FormModal>
  );
}

export function RenameModal({
  bucket,
  prefix,
  row,
  onDismiss,
  onDone,
}: BulkModalProps & { prefix: string; row: ObjectRow }) {
  const currentName = withoutTrailingDelimiter(row.name);
  const transfer = useTransfer(bucket);
  const form = useZodForm(renameSchema(currentName), { newName: currentName });

  const submit = form.handleSubmit(({ newName }) =>
    transfer.mutate(
      {
        rows: [row],
        sourcePrefix: prefix,
        destinationBucket: bucket,
        destinationPrefix: prefix,
        move: true,
        newName,
      },
      notifyBulkOutcome({
        success: () => `Renamed ${currentName} to ${newName}`,
        errorHeader: "Couldn't rename",
        then: onDone,
      }),
    ),
  );

  return (
    <FormModal
      header={`Rename ${row.isFolder ? "folder" : "object"}`}
      actionText='Rename'
      loading={transfer.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput control={form.control} name='newName' label='New name' autoFocus />
      {row.isFolder && (
        <Alert>
          S3 has no rename: every object in the folder is copied to the new name, then deleted.
        </Alert>
      )}
    </FormModal>
  );
}

type MetadataModalProps = ModalProps & { objectKey: string };

// Chờ đọc xong metadata hiện tại rồi mới mở form, để giá trị ban đầu đúng
export function EditMetadataModal(props: MetadataModalProps) {
  const head = useHeadObject(props.bucket, props.objectKey);
  if (!head.data) return null;
  return (
    <MetadataForm
      {...props}
      contentType={head.data.ContentType ?? ""}
      metadata={head.data.Metadata ?? {}}
    />
  );
}

function MetadataForm({
  bucket,
  objectKey,
  contentType: currentContentType,
  metadata: currentMetadata,
  onDismiss,
}: MetadataModalProps & { contentType: string; metadata: Record<string, string> }) {
  const editMetadata = useEditMetadata(bucket);
  const form = useZodForm(metadataSchema, {
    contentType: currentContentType,
    entries: Object.entries(currentMetadata).map(([key, value]) => ({ key, value })),
  });

  const submit = form.handleSubmit(({ contentType, entries: values }) => {
    // S3 lưu key metadata dạng chữ thường
    const metadata = Object.fromEntries(
      values.filter((entry) => entry.key).map((entry) => [entry.key.toLowerCase(), entry.value]),
    );
    editMetadata.mutate(
      { key: objectKey, contentType, metadata },
      notifyOutcome({
        success: `Updated metadata of ${fileNameOf(objectKey)}`,
        errorHeader: "Couldn't update metadata",
        then: onDismiss,
      }),
    );
  });

  return (
    <FormModal
      size='large'
      header='Edit metadata'
      actionText='Save changes'
      loading={editMetadata.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput
        control={form.control}
        name='contentType'
        label='Content-Type'
        placeholder='application/octet-stream'
      />
      <FormField
        label='User-defined metadata'
        description='Stored as x-amz-meta-<key>. Keys are lowercased.'
      >
        <Controller
          control={form.control}
          name='entries'
          render={({ field, formState }) => (
            <KeyValueEditor
              items={field.value}
              onChange={field.onChange}
              keyError={(index) => formState.errors.entries?.[index]?.key?.message}
              valueError={(index) => formState.errors.entries?.[index]?.value?.message}
              itemLabel='metadata key'
            />
          )}
        />
      </FormField>
    </FormModal>
  );
}

export function ObjectTagsModal({
  bucket,
  objectKey,
  onDismiss,
}: ModalProps & { objectKey: string }) {
  const tags = useObjectTags(bucket, objectKey);
  const saveTags = usePutObjectTags(bucket);
  if (!tags.data) return null;
  return (
    <TagsModal
      header={`Edit tags: ${fileNameOf(objectKey)}`}
      tags={tags.data}
      saving={saveTags.isPending}
      onDismiss={onDismiss}
      onSave={(next) =>
        saveTags.mutate(
          { key: objectKey, tags: next },
          notifyOutcome({
            success: "Saved tags",
            errorHeader: "Couldn't save tags",
            then: onDismiss,
          }),
        )
      }
    />
  );
}
