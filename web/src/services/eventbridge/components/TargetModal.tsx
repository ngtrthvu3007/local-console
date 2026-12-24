import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import type { Target } from "@aws-sdk/client-eventbridge";
import {
  FormInput,
  FormModal,
  FormRadioGroup,
  FormSelect,
  FormValueEditor,
} from "@shared/components/form";
import { notifyOutcome, useLoadedConfig, useZodForm } from "@shared/hooks";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import { TARGET_KIND_OPTIONS, useSaveTarget, useTargetOptions } from "../hooks/useTargets.ts";
import {
  ADD_TARGET_DEFAULTS,
  addTargetSchema,
  INPUT_MODES,
  NO_DEAD_LETTER_QUEUE,
  RETRY_ATTEMPTS,
  TARGET_KINDS,
  targetFormOf,
  toAddTargetInput,
  type AddableTargetKind,
} from "@localconsole/core/eventbridge";
import { ECS_TARGET_NAMES, EcsTargetFields } from "./EcsTargetFields.tsx";

const INPUT_MODE_ITEMS = [
  { value: "matched", label: INPUT_MODES.matched, description: "The whole event, as it arrived." },
  {
    value: "transformer",
    label: INPUT_MODES.transformer,
    description: "Pick values from the event and put them in a template.",
  },
  { value: "constant", label: INPUT_MODES.constant, description: "The same JSON every time." },
  { value: "path", label: INPUT_MODES.path, description: "One part of the event, by JSONPath." },
];

export interface EditedTarget {
  target: Target;
  kind: AddableTargetKind;
}

interface Props {
  bus: string;
  rule: string;
  edited?: EditedTarget;
  onDismiss: () => void;
}

export function TargetModal({ bus, rule, edited, onDismiss }: Props) {
  const saveTarget = useSaveTarget(bus, rule);
  const { region } = useLoadedConfig();
  const { optionsByKind, emptyText, fifoArns } = useTargetOptions(bus);
  const form = useZodForm(
    addTargetSchema(fifoArns),
    edited ? targetFormOf(edited.target, edited.kind) : ADD_TARGET_DEFAULTS,
  );
  const [kind, arn, inputMode] = useWatch({
    control: form.control,
    name: ["kind", "arn", "inputMode"],
  });
  const deadLetterOptions = [
    { value: NO_DEAD_LETTER_QUEUE, label: "None" },
    ...optionsByKind.sqs.filter((queue) => !fifoArns.has(queue.value)),
  ];

  useEffect(() => {
    if (!edited) form.setValue("arn", "");
  }, [kind, form, edited]);

  const submit = form.handleSubmit((values) => {
    const input = toAddTargetInput(values, { fifoArns, region });
    saveTarget.mutate(
      {
        input: { ...input, id: edited?.target.Id ?? input.id },
        existing: edited?.target,
      },
      notifyOutcome({
        success: edited ? "Saved target" : "Added target",
        errorHeader: edited ? "Couldn't save the target" : "Couldn't add the target",
        then: onDismiss,
      }),
    );
  });

  return (
    <FormModal
      header={edited ? "Edit target" : "Add target"}
      actionText={edited ? "Save" : "Add target"}
      loading={saveTarget.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormSelect
        control={form.control}
        name='kind'
        label='Type'
        options={TARGET_KIND_OPTIONS}
        disabled={Boolean(edited)}
      />
      <FormSelect
        control={form.control}
        name='arn'
        label={TARGET_KINDS[kind]}
        placeholder='Choose a resource'
        empty={emptyText[kind]}
        options={optionsByKind[kind]}
        disabled={Boolean(edited)}
      />
      {fifoArns.has(arn) && (
        <FormInput
          control={form.control}
          name='groupId'
          label='Message group ID'
          placeholder='order-42'
        />
      )}
      {kind === "ecs" && <EcsTargetFields control={form.control} names={ECS_TARGET_NAMES} />}
      <FormRadioGroup
        control={form.control}
        name='inputMode'
        label='Input'
        items={INPUT_MODE_ITEMS}
      />
      {inputMode === "transformer" && (
        <>
          <FormValueEditor
            control={form.control}
            name='inputPaths'
            label='Input paths'
            description='A JSON object of names and JSONPaths, such as {"id": "$.detail.id"}.'
            language='json'
            height={SHORT_EDITOR_HEIGHT_PX}
          />
          <FormValueEditor
            control={form.control}
            name='inputTemplate'
            label='Template'
            description='Use <name> for a value from Input paths.'
            language='text'
            height={SHORT_EDITOR_HEIGHT_PX}
          />
        </>
      )}
      {inputMode === "constant" && (
        <FormValueEditor
          control={form.control}
          name='constantInput'
          label='JSON'
          language='json'
          height={SHORT_EDITOR_HEIGHT_PX}
        />
      )}
      {inputMode === "path" && (
        <FormInput
          control={form.control}
          name='inputPath'
          label='JSONPath'
          placeholder='$.detail'
        />
      )}
      <FormSelect
        control={form.control}
        name='deadLetterArn'
        label='Dead-letter queue'
        description='Gets the events that still fail after every retry. Standard queues only.'
        options={deadLetterOptions}
      />
      <FormInput
        control={form.control}
        name='retryAttempts'
        label='Retry attempts'
        constraintText={`${RETRY_ATTEMPTS.min} to ${RETRY_ATTEMPTS.max}.`}
        type='number'
      />
    </FormModal>
  );
}
