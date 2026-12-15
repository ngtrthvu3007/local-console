import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import type { DistributionConfig, Origin } from "@aws-sdk/client-cloudfront";
import Box from "@cloudscape-design/components/box";
import FormField from "@cloudscape-design/components/form-field";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  FormInput,
  FormRadioGroup,
  FormSelect,
  FormTiles,
} from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { bucketOptions } from "@localconsole/core/s3";
import { useBuckets } from "../../s3/hooks/useBuckets.ts";
import {
  DOMAIN_DESCRIPTION,
  ORIGIN_DEFAULTS,
  ORIGIN_PORTS,
  ORIGIN_PROTOCOL_LABELS,
  ORIGIN_TYPES,
  type OriginProtocol,
  defaultOriginId,
  originFormOf,
  originFromForm,
  otherOriginIds,
  withOrigin,
  originSchema,
} from "@localconsole/core/cloudfront";
import { useUpdateDistribution } from "../hooks/useDistributions.ts";

const TYPE_ITEMS = [
  { value: ORIGIN_TYPES.s3, label: "S3 bucket", description: "A bucket in Floci." },
  {
    value: ORIGIN_TYPES.custom,
    label: "Custom origin",
    description: "An HTTP server, like your API.",
  },
];
const PROTOCOL_ITEMS = Object.entries(ORIGIN_PROTOCOL_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const isOriginProtocol = (value: string): value is OriginProtocol => value in ORIGIN_PORTS;

interface Props {
  distributionId: string;
  config: DistributionConfig;
  origin?: Origin;
  onDismiss: () => void;
}

// Edit sends only the form's fields; withOrigin keeps OAC, timeouts and headers
export function OriginModal({ distributionId, config, origin, onDismiss }: Props) {
  const { region } = useLoadedConfig();
  const buckets = useBuckets();
  const update = useUpdateDistribution(distributionId);
  const editing = Boolean(origin);
  const form = useZodForm(
    originSchema(otherOriginIds(config, origin?.Id)),
    origin ? originFormOf(origin) : ORIGIN_DEFAULTS,
  );
  const [type, bucket, domain] = useWatch({
    control: form.control,
    name: ["type", "bucket", "domain"],
  });
  const originDomain = defaultOriginId({ type, bucket, domain }, region);

  useEffect(() => {
    if (!editing && !form.getFieldState("id").isDirty) form.setValue("id", originDomain);
  }, [editing, form, originDomain]);

  const submit = form.handleSubmit((values) => {
    const next = originFromForm({ ...values, port: Number(values.port) }, region, origin);
    update.mutate(
      (latest) => withOrigin(latest, next, { replace: editing }),
      notifyOutcome({
        success: `Saved origin ${values.id}`,
        errorHeader: "Couldn't save origin",
        then: onDismiss,
      }),
    );
  });

  return (
    <FormModal
      header={editing ? `Edit origin ${origin?.Id}` : "Create origin"}
      actionText={editing ? "Save" : "Create origin"}
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <SpaceBetween size='m'>
        {editing ? (
          <FormField label='Origin type'>
            <Box>{type === ORIGIN_TYPES.s3 ? "S3 bucket" : "Custom origin"}</Box>
          </FormField>
        ) : (
          <FormTiles control={form.control} name='type' label='Origin type' items={TYPE_ITEMS} />
        )}
        {type === ORIGIN_TYPES.s3 ? (
          <FormSelect
            control={form.control}
            name='bucket'
            label='Bucket'
            placeholder='Choose a bucket'
            options={bucketOptions(buckets.data)}
          />
        ) : (
          <>
            <FormInput
              control={form.control}
              name='domain'
              label='Origin domain'
              placeholder='api.example.com'
              description={DOMAIN_DESCRIPTION}
            />
            <FormRadioGroup
              control={form.control}
              name='protocol'
              label='Protocol'
              items={PROTOCOL_ITEMS}
              onChange={(value) => {
                if (!form.getFieldState("port").isDirty && isOriginProtocol(value)) {
                  form.setValue("port", String(ORIGIN_PORTS[value]));
                }
              }}
            />
            <FormInput control={form.control} name='port' label='Port' />
          </>
        )}
        <FormInput
          control={form.control}
          name='path'
          label='Origin path - optional'
          placeholder='/v1'
          constraintText="Starts with / and doesn't end with /."
        />
        {editing ? (
          <FormField label='Origin ID' description='Behaviors point to the origin by its ID.'>
            <Box>{origin?.Id}</Box>
          </FormField>
        ) : (
          <FormInput control={form.control} name='id' label='Origin ID' />
        )}
      </SpaceBetween>
    </FormModal>
  );
}
