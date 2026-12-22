import { useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { useWatch } from "react-hook-form";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import type { SegmentedControlProps } from "@cloudscape-design/components/segmented-control";
import { commandHighlight } from "@shared/commandHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { FormSegmentedControl, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { MILLISECONDS_PER_SECOND, formatDate } from "@localconsole/core/shared";
import { notifyError } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import {
  DEFAULT_PRESIGN_EXPIRY,
  PRESIGN_EXPIRY_OPTIONS,
  PRESIGN_METHOD_LABELS,
  PRESIGN_METHODS,
  PRESIGN_SIGNATURE_NOTE,
  fileNameOf,
  s3Uri,
  presignSchema,
  type PresignOptions,
} from "@localconsole/core/s3";
import { useS3Service } from "../hooks/useS3Service.ts";

const METHOD_OPTIONS: SegmentedControlProps.Option[] = PRESIGN_METHODS.map((method) => ({
  id: method,
  text: PRESIGN_METHOD_LABELS[method],
}));

const [DEFAULT_METHOD] = PRESIGN_METHODS;
const INITIAL_VALUES = { method: DEFAULT_METHOD, expiresIn: DEFAULT_PRESIGN_EXPIRY.value };

const curlUploadCommand = (fileName: string, url: string) =>
  `curl -X PUT -T ./${fileName} "${url}"`;

interface Props {
  bucket: string;
  objectKey: string;
  onDismiss: () => void;
}

export function PresignModal({ bucket, objectKey, onDismiss }: Props) {
  const s3 = useS3Service();
  const form = useZodForm(presignSchema, INITIAL_VALUES);
  const [method, expiresIn] = useWatch({ control: form.control, name: ["method", "expiresIn"] });

  const presign = useMutation({
    mutationFn: async (options: Pick<PresignOptions, "method" | "expiresIn">) => {
      const url = await s3.presign({ bucket, key: objectKey, ...options });
      return { url, expiresAt: new Date(Date.now() + options.expiresIn * MILLISECONDS_PER_SECOND) };
    },
    onError: (error) => notifyError(error, "Couldn't create the URL"),
  });
  const { data: signed, reset } = presign;

  useEffect(() => reset(), [reset, method, expiresIn]);

  const submit = form.handleSubmit((values) =>
    presign.mutate({ method: values.method, expiresIn: Number(values.expiresIn) }),
  );

  return (
    <FormModal
      size='large'
      header='Share with a pre-signed URL'
      actionText='Create URL'
      cancelText='Close'
      loading={presign.isPending}
      disabled={Boolean(signed)}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <Box color='text-body-secondary'>{s3Uri(bucket, objectKey)}</Box>
      <FormSegmentedControl
        control={form.control}
        name='method'
        label='Allow'
        options={METHOD_OPTIONS}
      />
      <FormSelect
        control={form.control}
        name='expiresIn'
        label='Expires in'
        options={PRESIGN_EXPIRY_OPTIONS}
      />
      {signed && (
        <FormField
          label='URL'
          description={`Valid until ${formatDate(signed.expiresAt)}. ${PRESIGN_SIGNATURE_NOTE}`}
        >
          <CodeSnippet code={signed.url} wrap />
        </FormField>
      )}
      {signed && method === "PUT" && (
        <FormField label='Upload with curl'>
          <CodeSnippet
            code={curlUploadCommand(fileNameOf(objectKey), signed.url)}
            highlight={commandHighlight}
            wrap
          />
        </FormField>
      )}
    </FormModal>
  );
}
