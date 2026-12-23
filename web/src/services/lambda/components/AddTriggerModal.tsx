import type { ReactNode } from "react";
import { useWatch } from "react-hook-form";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormRadioGroup, FormSelect } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { useTables } from "../../dynamodb/hooks/useTables.ts";
import { dynamodbRoutes } from "@localconsole/core/dynamodb";
import { useStreams } from "../../kinesis/hooks/useStreams.ts";
import { kinesisRoutes } from "@localconsole/core/kinesis";
import { bucketOptions } from "@localconsole/core/s3";
import { EventFilterFields } from "../../s3/components/EventFilterFields.tsx";
import { useBuckets } from "../../s3/hooks/useBuckets.ts";
import { useQueues } from "../../sqs/hooks/useQueues.ts";
import { sqsRoutes } from "@localconsole/core/sqs";
import {
  ADD_TRIGGER_DEFAULTS,
  ALREADY_TRIGGERED,
  DEFAULT_BATCH_SIZES,
  S3_TRIGGER_EVENTS,
  STREAM_OFF,
  TRIGGER_SOURCES,
  type TriggerSource,
  triggerSchema,
  type AddTriggerInput,
} from "@localconsole/core/lambda";
import { QueueOptionFields, StreamOptionFields } from "./MappingOptionsFields.tsx";

const SOURCE_ITEMS = Object.entries(TRIGGER_SOURCES).map(([value, label]) => ({ value, label }));

interface Props {
  linkedSourceArns: readonly string[];
  saving: boolean;
  onSave: (values: AddTriggerInput) => void;
  onDismiss: () => void;
}

export function AddTriggerModal({ linkedSourceArns, saving, onSave, onDismiss }: Props) {
  const follow = useFollow();
  const buckets = useBuckets();
  const queues = useQueues();
  const tables = useTables();
  const streams = useStreams();
  const form = useZodForm(triggerSchema, ADD_TRIGGER_DEFAULTS);
  const source = useWatch({ control: form.control, name: "source" });
  // Tables without a stream are disabled in the dropdown; don't enable streams on the user's behalf
  const linked = (arn?: string) => Boolean(arn && linkedSourceArns.includes(arn));
  const tableOptions = (tables.data ?? []).map((table) => {
    const streamOn = Boolean(table.LatestStreamArn && table.StreamSpecification?.StreamEnabled);
    const triggered = linked(table.LatestStreamArn);
    return {
      value: table.TableName!,
      label: table.TableName!,
      disabled: !streamOn || triggered,
      description: !streamOn ? STREAM_OFF : triggered ? ALREADY_TRIGGERED : undefined,
    };
  });

  const changeSource = (nextSource: TriggerSource) => {
    const batchSize = DEFAULT_BATCH_SIZES[nextSource];
    if (batchSize) form.setValue("batchSize", String(batchSize));
  };
  const kinesisOptions = (streams.data ?? []).map((stream) => ({
    value: stream.arn,
    label: stream.name,
    disabled: linked(stream.arn),
    description: linked(stream.arn) ? ALREADY_TRIGGERED : undefined,
  }));
  const queueOptions = (queues.data ?? []).map((queue) => ({
    value: queue.arn,
    label: queue.name,
    disabled: linked(queue.arn),
    description: linked(queue.arn) ? ALREADY_TRIGGERED : queue.arn,
  }));

  // Wrap in SpaceBetween: a fragment loses FormModal's spacing between fields
  const s3Fields = (
    <SpaceBetween size='m'>
      <FormSelect
        control={form.control}
        name='bucket'
        label='Bucket'
        placeholder='Choose a bucket'
        empty='No buckets'
        options={bucketOptions(buckets.data)}
      />
      <EventFilterFields control={form.control} eventTypes={S3_TRIGGER_EVENTS} />
    </SpaceBetween>
  );

  const sqsFields = (
    <SpaceBetween size='m'>
      <FormSelect
        control={form.control}
        name='queueArn'
        label='Queue'
        description={
          <Link href={sqsRoutes.createQueue} onFollow={follow}>
            Create a queue
          </Link>
        }
        placeholder='Choose a queue'
        empty='No queues'
        options={queueOptions}
      />
      <QueueOptionFields form={form} />
    </SpaceBetween>
  );

  const streamHint = (
    <>
      Only tables with a stream can trigger a function.{" "}
      <Link href={dynamodbRoutes.tables} onFollow={follow}>
        Turn on a table's stream in its Settings
      </Link>
    </>
  );

  const dynamodbFields = (
    <SpaceBetween size='m'>
      <FormSelect
        control={form.control}
        name='table'
        label='Table'
        description={streamHint}
        options={tableOptions}
      />
      <StreamOptionFields form={form} source='dynamodb' />
    </SpaceBetween>
  );

  const kinesisFields = (
    <SpaceBetween size='m'>
      <FormSelect
        control={form.control}
        name='stream'
        label='Data stream'
        description={
          <Link href={kinesisRoutes.createStream} onFollow={follow}>
            Create a data stream
          </Link>
        }
        placeholder='Choose a data stream'
        empty='No data streams'
        options={kinesisOptions}
      />
      <StreamOptionFields form={form} source='kinesis' />
    </SpaceBetween>
  );

  const fieldsBySource: Record<TriggerSource, ReactNode> = {
    s3: s3Fields,
    sqs: sqsFields,
    dynamodb: dynamodbFields,
    kinesis: kinesisFields,
  };

  return (
    <FormModal
      size='large'
      header='Add trigger'
      actionText='Add'
      loading={saving}
      onSubmit={form.handleSubmit(onSave)}
      onDismiss={onDismiss}
    >
      <FormRadioGroup
        control={form.control}
        name='source'
        label='Source'
        items={SOURCE_ITEMS}
        onChange={(value) => changeSource(value as TriggerSource)}
      />
      {fieldsBySource[source]}
    </FormModal>
  );
}
