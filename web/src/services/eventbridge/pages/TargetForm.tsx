import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import { useNavigate, useParams } from "react-router";
import type { Target } from "@aws-sdk/client-eventbridge";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { pageState } from "@shared/components";
import {
  FormInput,
  FormPage,
  FormSelect,
  FormTiles,
  FormValueEditor,
} from "@shared/components/form";
import { notifyOutcome, useBreadcrumbs, useLoadedConfig, useZodForm } from "@shared/hooks";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";
import {
  ADD_TARGET_DEFAULTS,
  addableKindOf,
  addTargetSchema,
  eventbridgeRoutes,
  INPUT_MODES,
  NO_DEAD_LETTER_QUEUE,
  RETRY_ATTEMPTS,
  TARGET_KINDS,
  targetFormOf,
  toAddTargetInput,
  type AddableTargetKind,
} from "@localconsole/core/eventbridge";
import { ECS_TARGET_NAMES, EcsTargetFields } from "../components/EcsTargetFields.tsx";
import {
  TARGET_KIND_OPTIONS,
  useSaveTarget,
  useTargetOptions,
  useTargets,
} from "../hooks/useTargets.ts";
import { ruleCrumbs } from "../routes.ts";
import { isNotFoundError } from "@localconsole/core/shared";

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

interface FormProps {
  bus: string;
  rule: string;
  edited?: { target: Target; kind: AddableTargetKind };
}

function TargetFormView({ bus, rule, edited }: FormProps) {
  const navigate = useNavigate();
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
  const ruleHref = eventbridgeRoutes.rule(bus, rule);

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
        then: () => navigate(ruleHref),
      }),
    );
  });

  return (
    <FormPage
      title={edited ? "Edit target" : "Add target"}
      cancelHref={ruleHref}
      actionText={edited ? "Save" : "Add target"}
      loading={saveTarget.isPending}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>Target</Header>}>
          <SpaceBetween size='l'>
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
            {kind === "ecs" && (
              <SpaceBetween size='l'>
                <EcsTargetFields control={form.control} names={ECS_TARGET_NAMES} />
              </SpaceBetween>
            )}
            <FormTiles
              control={form.control}
              name='inputMode'
              label='Input'
              items={INPUT_MODE_ITEMS}
            />
            {inputMode === "transformer" && (
              <SpaceBetween size='l'>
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
              </SpaceBetween>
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
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>Retry policy and dead-letter queue</Header>}>
          <ColumnLayout columns={2}>
            <FormInput
              control={form.control}
              name='retryAttempts'
              label='Retry attempts'
              constraintText={`${RETRY_ATTEMPTS.min} to ${RETRY_ATTEMPTS.max}.`}
              type='number'
            />
            <FormSelect
              control={form.control}
              name='deadLetterArn'
              label='Dead-letter queue'
              constraintText='Gets the events that still fail after every retry. Standard queues only.'
              options={deadLetterOptions}
            />
          </ColumnLayout>
        </Container>
      </SpaceBetween>
    </FormPage>
  );
}

export function TargetForm() {
  const { bus = "", rule = "", target: targetId } = useParams();
  const targets = useTargets(bus, rule);

  useBreadcrumbs([
    ...ruleCrumbs(bus, rule),
    targetId
      ? { text: "Edit target", href: eventbridgeRoutes.editTarget(bus, rule, targetId) }
      : { text: "Add target", href: eventbridgeRoutes.createTarget(bus, rule) },
  ]);

  if (!targetId) return <TargetFormView bus={bus} rule={rule} />;

  const target = targets.data?.find(({ Id }) => Id === targetId);
  const kind = target && addableKindOf(target.Arn ?? "");
  const ready = Boolean(target && kind);
  const state = pageState(targets, {
    ready,
    notFound:
      (Boolean(targets.data) && !ready) || (targets.isError && isNotFoundError(targets.error)),
    title: `Target ${targetId} not found`,
    backHref: eventbridgeRoutes.rule(bus, rule),
    backText: "View rule",
  });
  if (state || !target || !kind) return state;

  return <TargetFormView bus={bus} rule={rule} edited={{ target, kind }} />;
}
