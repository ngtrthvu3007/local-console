import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import { useNavigate, useParams, useSearchParams } from "react-router";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import FormField from "@cloudscape-design/components/form-field";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { pageState } from "@shared/components";
import {
  FormCheckbox,
  FormInput,
  FormPage,
  FormSelect,
  FormTiles,
  FormValueEditor,
} from "@shared/components/form";
import { notifyOutcome, useBreadcrumbs, useLoadedConfig, useZodForm } from "@shared/hooks";
import { ECS_TARGET_NAMES, EcsTargetFields } from "../components/EcsTargetFields.tsx";
import { TargetResource } from "../components/TargetResource.tsx";
import {
  AT_DESCRIPTION,
  CRON_DESCRIPTION,
  DEFAULT_EVENT_SOURCE,
  DEFAULT_SCHEDULE_GROUP,
  FALLBACK_TIMEZONE,
  FLEXIBLE_DESCRIPTION,
  INPUT_DESCRIPTION,
  LOCKED_TARGET_NOTE,
  FLEXIBLE_MODES,
  RATE_UNITS,
  SCHEDULE_KINDS,
  NAME_MAX_LENGTH,
  nameConstraint,
  scheduleFormValues,
  scheduleSchema,
  toSaveScheduleInput,
  type Schedule,
  TARGET_KINDS,
  SEARCH_PARAMS,
  eventbridgeRoutes,
} from "@localconsole/core/eventbridge";
import { useSaveSchedule, useSchedule, useScheduleGroups } from "../hooks/useSchedules.ts";
import { TARGET_KIND_OPTIONS, useTargetOptions } from "../hooks/useTargets.ts";
import { schedulesCrumbs } from "../routes.ts";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

// Browsers list only canonical names (Asia/Saigon): add the current value so the select isn't empty
const timezones = (current?: string) => {
  const names = new Set([FALLBACK_TIMEZONE, ...Intl.supportedValuesOf("timeZone")]);
  if (current) names.add(current);
  return [...names].sort();
};

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const KIND_ITEMS = Object.entries(SCHEDULE_KINDS).map(([value, label]) => ({ value, label }));

const FLEXIBLE_ITEMS = [
  { value: FLEXIBLE_MODES.off, label: "Off" },
  { value: FLEXIBLE_MODES.flexible, label: "Flexible", description: FLEXIBLE_DESCRIPTION },
];

const RATE_UNIT_OPTIONS = RATE_UNITS.map((unit) => ({ value: unit }));

interface FormProps {
  group: string;
  existing?: Schedule;
}

function ScheduleFormView({ group, existing }: FormProps) {
  const navigate = useNavigate();
  const groups = useScheduleGroups();
  const { optionsByKind, emptyText, fifoArns } = useTargetOptions();
  const save = useSaveSchedule(Boolean(existing));
  const { region } = useLoadedConfig();

  const form = useZodForm(
    scheduleSchema(fifoArns),
    scheduleFormValues(group, existing, browserTimezone()),
  );

  const [kind, flexMode, targetKind, targetArn] = useWatch({
    control: form.control,
    name: ["kind", "flexMode", "targetKind", "targetArn"],
  });

  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      if (name === "targetKind") form.setValue("targetArn", "");
    });

    return () => subscription.unsubscribe();
  }, [form]);

  const cancelHref = existing
    ? eventbridgeRoutes.schedule(group, existing.Name ?? "")
    : eventbridgeRoutes.schedules(group);

  const submit = form.handleSubmit((values) => {
    const input = toSaveScheduleInput(values, existing, { fifoArns, region });

    save.mutate(
      input,
      notifyOutcome({
        success: existing ? `Saved schedule ${values.name}` : `Created schedule ${values.name}`,
        errorHeader: `Couldn't save ${values.name}`,
        then: () => navigate(eventbridgeRoutes.schedule(values.group, values.name)),
      }),
    );
  });

  const groupOptions = (groups.data ?? [DEFAULT_SCHEDULE_GROUP]).map((name) => ({ value: name }));

  const timezoneOptions = timezones(existing?.ScheduleExpressionTimezone).map((name) => ({
    value: name,
    // Finds America/New_York when people type "new york"
    filteringTags: [name.replaceAll("_", " ")],
  }));

  const detailsContainer = (
    <Container header={<Header variant='h2'>Schedule details</Header>}>
      <SpaceBetween size='l'>
        {existing ? (
          <SpaceBetween size='l'>
            <FormField label='Name'>
              <Box>{existing.Name}</Box>
            </FormField>
            <FormField label='Schedule group'>
              <Box>{existing.GroupName}</Box>
            </FormField>
          </SpaceBetween>
        ) : (
          <SpaceBetween size='l'>
            <FormInput
              control={form.control}
              name='name'
              label='Name'
              constraintText={nameConstraint(NAME_MAX_LENGTH)}
              placeholder='daily-report'
              autoFocus
            />
            <FormSelect
              control={form.control}
              name='group'
              label='Schedule group'
              options={groupOptions}
            />
          </SpaceBetween>
        )}
        <FormInput control={form.control} name='description' label='Description - optional' />
        <FormCheckbox control={form.control} name='enabled' text='Enabled' />
      </SpaceBetween>
    </Container>
  );

  const scheduleContainer = (
    <Container header={<Header variant='h2'>Schedule</Header>}>
      <SpaceBetween size='l'>
        <FormTiles control={form.control} name='kind' label='Schedule type' items={KIND_ITEMS} />
        {kind === "at" && (
          <SpaceBetween size='l'>
            <FormInput
              control={form.control}
              name='atTime'
              label='Date and time'
              description={AT_DESCRIPTION}
              placeholder='2030-01-31T09:00:00'
            />
            <FormCheckbox
              control={form.control}
              name='deleteAfter'
              text='Delete after completion'
              description='The schedule is removed after it runs once.'
            />
          </SpaceBetween>
        )}
        {kind === "rate" && (
          <SpaceBetween size='l' direction='horizontal'>
            <FormInput control={form.control} name='rateValue' label='Rate' />
            <FormSelect
              control={form.control}
              name='rateUnit'
              label='Unit'
              options={RATE_UNIT_OPTIONS}
            />
          </SpaceBetween>
        )}
        {kind === "cron" && (
          <FormInput
            control={form.control}
            name='cron'
            label='Cron expression'
            description={CRON_DESCRIPTION}
            placeholder='0 9 ? * MON-FRI *'
          />
        )}
        {kind !== "rate" && (
          <FormSelect
            control={form.control}
            name='timezone'
            label='Time zone'
            options={timezoneOptions}
          />
        )}
        <FormTiles
          control={form.control}
          name='flexMode'
          label='Flexible time window'
          items={FLEXIBLE_ITEMS}
        />
        {flexMode === FLEXIBLE_MODES.flexible && (
          <FormInput control={form.control} name='flexMinutes' label='Window (minutes)' />
        )}
      </SpaceBetween>
    </Container>
  );

  const targetContainer = (
    <Container header={<Header variant='h2'>Target</Header>}>
      {targetKind === "other" ? (
        <SpaceBetween size='s'>
          <TargetResource arn={targetArn} />
          <Box color='text-body-secondary'>{LOCKED_TARGET_NOTE}</Box>
        </SpaceBetween>
      ) : (
        <SpaceBetween size='l'>
          <FormSelect
            control={form.control}
            name='targetKind'
            label='Target type'
            options={TARGET_KIND_OPTIONS}
          />
          <FormSelect
            control={form.control}
            name='targetArn'
            label={TARGET_KINDS[targetKind]}
            placeholder='Choose a resource'
            empty={emptyText[targetKind]}
            options={optionsByKind[targetKind]}
          />
          {fifoArns.has(targetArn) && (
            <FormInput
              control={form.control}
              name='groupId'
              label='Message group ID'
              placeholder='order-42'
            />
          )}
          {targetKind === "eventbus" && (
            <SpaceBetween size='l'>
              <FormInput
                control={form.control}
                name='source'
                label='Source'
                placeholder={DEFAULT_EVENT_SOURCE}
              />
              <FormInput
                control={form.control}
                name='detailType'
                label='Detail type'
                placeholder='OrderCreated'
              />
            </SpaceBetween>
          )}
          {targetKind === "ecs" && (
            <SpaceBetween size='l'>
              <EcsTargetFields control={form.control} names={ECS_TARGET_NAMES} />
            </SpaceBetween>
          )}
          <SpaceBetween size='xs'>
            <FormValueEditor
              control={form.control}
              name='input'
              label='Input - optional'
              height={SHORT_EDITOR_HEIGHT_PX}
            />
            <Box color='text-body-secondary'>{INPUT_DESCRIPTION}</Box>
          </SpaceBetween>
        </SpaceBetween>
      )}
    </Container>
  );

  return (
    <FormPage
      title={existing ? `Edit ${existing.Name}` : "Create schedule"}
      cancelHref={cancelHref}
      actionText={existing ? "Save" : "Create schedule"}
      loading={save.isPending}
      onSubmit={submit}
    >
      <SpaceBetween size='l'>
        {detailsContainer}
        {scheduleContainer}
        {targetContainer}
      </SpaceBetween>
    </FormPage>
  );
}

export function ScheduleForm() {
  const { group: groupParam, name = "" } = useParams();
  const [searchParams] = useSearchParams();
  const editing = Boolean(name);
  const group = groupParam ?? searchParams.get(SEARCH_PARAMS.group) ?? DEFAULT_SCHEDULE_GROUP;
  const existing = useSchedule(group, name);

  useBreadcrumbs([
    ...schedulesCrumbs,
    editing
      ? { text: `Edit ${name}`, href: eventbridgeRoutes.editSchedule(group, name) }
      : { text: "Create schedule", href: eventbridgeRoutes.createSchedule(group) },
  ]);

  if (!editing) return <ScheduleFormView group={group} />;

  const state = pageState(existing, {
    ready: Boolean(existing.data),
    title: `Schedule ${name} not found`,
    backHref: eventbridgeRoutes.schedules(group),
    backText: "View schedules",
  });

  if (state || !existing.data) return state;

  return <ScheduleFormView group={group} existing={existing.data} />;
}
