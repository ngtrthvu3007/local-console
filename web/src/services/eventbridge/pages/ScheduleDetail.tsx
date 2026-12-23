import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { ActionBar, type BarAction } from "@shared/components/ActionBar.tsx";
import { copyToClipboard } from "@shared/clipboard.ts";
import jsonHighlight from "@cloudscape-design/code-view/highlight/json";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import {
  DETAIL_SEPARATOR,
  NOT_AVAILABLE,
  reformatJson,
  isNotFoundError,
  lastArnPart,
} from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { EnabledStatus } from "@shared/components/StatusBadge.tsx";
import { StackLink } from "@shared/StackLink.tsx";
import { scheduleSample } from "../codeSamples.ts";
import { EventBridgeHelp } from "../help.tsx";
import { DeleteSchedulesModal } from "../components/DeleteSchedulesModal.tsx";
import { TargetResource } from "../components/TargetResource.tsx";
import { QueueLink } from "../../sqs/components/QueueLink.tsx";
import {
  AFTER_COMPLETION,
  FLEXIBLE_MODES,
  SCHEDULE_STATES,
  parseExpression,
  toScheduleRow,
  type Schedule,
  TARGET_KINDS,
  targetKindOfArn,
  eventbridgeRoutes,
} from "@localconsole/core/eventbridge";
import { useSchedule, useSetSchedulesEnabled } from "../hooks/useSchedules.ts";
import { scheduleCrumbs } from "../routes.ts";

const DETAILS_COLUMNS = 3;
const TARGET_COLUMNS = 2;

function flexibleWindow(schedule: Schedule): string {
  const window = schedule.FlexibleTimeWindow;
  return window?.Mode === FLEXIBLE_MODES.flexible
    ? `Flexible, ${window.MaximumWindowInMinutes} minutes`
    : "Off";
}

function ScheduleView({ schedule }: { schedule: Schedule }) {
  const navigate = useNavigate();
  const { ref, compact } = useIsCompact();
  const { ref: detailsRef, compact: phone } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const [deleting, setDeleting] = useState(false);
  const setEnabled = useSetSchedulesEnabled();

  const row = toScheduleRow({ ...schedule, Target: schedule.Target });
  const enabled = schedule.State === SCHEDULE_STATES.enabled;
  const kind = parseExpression(schedule.ScheduleExpression ?? "").kind;
  const target = schedule.Target;

  const toggleState = () =>
    setEnabled.mutate(
      { rows: [row], enabled: !enabled },
      notifyOutcome({
        success: enabled ? "Disabled schedule" : "Enabled schedule",
        errorHeader: "Couldn't change the schedule state",
      }),
    );

  const barActions: BarAction[] = [
    {
      id: "state",
      text: enabled ? "Disable" : "Enable",
      loading: setEnabled.isPending,
      onClick: toggleState,
    },
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
    {
      id: "edit",
      text: "Edit",
      primary: true,
      href: eventbridgeRoutes.editSchedule(row.group, row.name),
    },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          <EnabledStatus enabled={enabled} />
          {DETAIL_SEPARATOR}
          {[
            kind === "at" ? "One-time" : "Recurring",
            schedule.ScheduleExpression,
            schedule.ScheduleExpressionTimezone,
          ]
            .filter(Boolean)
            .join(DETAIL_SEPARATOR)}
          <StackLink separated type='AWS::Scheduler::Schedule' physicalId={row.name} />
        </>
      }
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={[{ id: "copy", text: "Copy ARN" }]}
          onMenuItemClick={() => copyToClipboard(schedule.Arn ?? "", "ARN")}
        />
      }
    >
      {row.name}
    </Header>
  );

  const scheduleItems: KeyValuePairsProps.Item[] = [
    { label: "Expression", value: schedule.ScheduleExpression ?? NOT_AVAILABLE },
    { label: "Time zone", value: schedule.ScheduleExpressionTimezone ?? NOT_AVAILABLE },
    { label: "Flexible time window", value: flexibleWindow(schedule) },
    { label: "State", value: enabled ? "Enabled" : "Disabled" },
    { label: "Group", value: row.group },
    ...(kind === "at"
      ? [
          {
            label: "Delete after completion",
            value: schedule.ActionAfterCompletion === AFTER_COMPLETION.delete ? "Yes" : "No",
          },
        ]
      : []),
    { label: "Description", value: schedule.Description ?? NOT_AVAILABLE },
  ];
  const targetItems: KeyValuePairsProps.Item[] = [
    { label: "Type", value: TARGET_KINDS[targetKindOfArn(target?.Arn ?? "")] },
    {
      label: "Resource",
      value: (
        <TargetResource
          arn={target?.Arn ?? ""}
          ecsTaskDefinition={target?.EcsParameters?.TaskDefinitionArn}
        />
      ),
    },
    ...(target?.DeadLetterConfig?.Arn
      ? [
          {
            label: "Dead-letter queue",
            value: <QueueLink name={lastArnPart(target.DeadLetterConfig.Arn)} />,
          },
        ]
      : []),
    ...(target?.Input
      ? [
          {
            label: "Input",
            value: <CodeSnippet code={reformatJson(target.Input)} highlight={jsonHighlight} />,
          },
        ]
      : []),
  ];

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <div ref={detailsRef}>
          <SpaceBetween size='l'>
            <Container header={<Header variant='h2'>Schedule</Header>}>
              <DetailPairs
                columns={phone ? 1 : DETAILS_COLUMNS}
                wideItems={[{ label: "ARN", value: copyable(schedule.Arn) }]}
                items={scheduleItems}
              />
            </Container>
            <Container header={<Header variant='h2'>Target</Header>}>
              <KeyValuePairs columns={phone ? 1 : TARGET_COLUMNS} items={targetItems} />
            </Container>
            <ConnectCard sample={scheduleSample(schedule)} />
          </SpaceBetween>
        </div>
      </ContentLayout>
      {deleting && (
        <DeleteSchedulesModal
          schedules={[row]}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(eventbridgeRoutes.schedules(row.group))}
        />
      )}
    </div>
  );
}

export function ScheduleDetail() {
  const { group = "", name = "" } = useParams();
  const details = useSchedule(group, name);

  useBreadcrumbs(scheduleCrumbs(group, name));
  useHelpPanel(EventBridgeHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isNotFoundError(details.error),
    title: `Schedule ${name} not found`,
    backHref: eventbridgeRoutes.schedules(group),
    backText: "View schedules",
  });
  if (state || !details.data) return state;

  return <ScheduleView schedule={details.data} />;
}
