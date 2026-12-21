import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import type { DescribeExecutionCommandOutput } from "@aws-sdk/client-sfn";
import Alert from "@cloudscape-design/components/alert";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { StatusBadge } from "@shared/components/StatusBadge.tsx";
import { ActionBar, type BarAction } from "@shared/components/ActionBar.tsx";
import { ConfirmModal } from "@shared/components/ConfirmModal.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { copyToClipboard } from "@shared/clipboard.ts";
import { DETAIL_SEPARATOR, formatDate, lastArnPart, reformatJson } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { StartExecutionModal } from "../components/StartExecutionModal.tsx";
import { StepFunctionsHelp } from "../help.tsx";
import { StateMachineLink } from "../components/StateMachineLink.tsx";
import { PayloadBlock, StepsTable } from "../components/StepsTable.tsx";
import {
  RUNNING_STATUS,
  stateMachineOfExecutionArn,
  buildSteps,
  canRerun,
  isExecutionMissing,
  SEARCH_PARAMS,
  stepfunctionsRoutes,
} from "@localconsole/core/stepfunctions";
import { EXECUTION_STATUS_STYLES } from "../constants.ts";
import { useExecution, useExecutionHistory, useStopExecution } from "../hooks/useExecutions.ts";
import { stateMachineCrumbs } from "../routes.ts";

const MENU_ITEMS = { copy: "copy", rerun: "rerun" } as const;

function ExecutionView({ execution }: { execution: DescribeExecutionCommandOutput }) {
  const arn = execution.executionArn ?? "";
  const { ref, compact } = useIsCompact();
  const running = execution.status === RUNNING_STATUS;
  const history = useExecutionHistory(arn, running);
  const stop = useStopExecution(arn);
  const [stopping, setStopping] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const machineArn = execution.stateMachineArn ?? "";
  const machine = lastArnPart(machineArn);
  const steps = useMemo(
    () => buildSteps(history.data ?? [], execution.status ?? ""),
    [history.data, execution.status],
  );

  const barActions: BarAction[] = running
    ? [{ id: "stop", text: "Stop execution", primary: true, onClick: () => setStopping(true) }]
    : [];

  const menuItems = [
    { id: MENU_ITEMS.copy, text: "Copy ARN" },
    ...(canRerun(execution)
      ? [{ id: MENU_ITEMS.rerun, text: "New execution with same input" }]
      : []),
  ];

  const onMenuItemClick = (id: string) =>
    id === MENU_ITEMS.rerun ? setRerunning(true) : copyToClipboard(arn, "ARN");

  const header = (
    <Header
      variant='h1'
      // Header's description is a <p>: inline elements only
      description={
        <>
          <StatusBadge status={execution.status} styles={EXECUTION_STATUS_STYLES} />
          {DETAIL_SEPARATOR}
          <StateMachineLink name={machine} />
          {DETAIL_SEPARATOR}
          Started {formatDate(execution.startDate)}
        </>
      }
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={menuItems}
          onMenuItemClick={onMenuItemClick}
        />
      }
    >
      {execution.name}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <SpaceBetween size='l'>
          {execution.error && (
            <Alert type='error' header={execution.error}>
              {execution.cause}
            </Alert>
          )}
          <Container>
            {/* DescribeExecution flags payloads left out of the result (too large) with included = false */}
            <ColumnLayout columns={2}>
              <PayloadBlock
                title='Input'
                json={execution.input}
                truncated={execution.inputDetails?.included === false}
              />
              <PayloadBlock
                title='Output'
                json={execution.output}
                truncated={execution.outputDetails?.included === false}
              />
            </ColumnLayout>
          </Container>
          <StepsTable steps={steps} query={history} />
        </SpaceBetween>
      </ContentLayout>
      <ConfirmModal
        visible={stopping}
        header='Stop execution'
        actionText='Stop execution'
        loading={stop.isPending}
        onDismiss={() => setStopping(false)}
        onConfirm={() =>
          stop.mutate(
            undefined,
            notifyOutcome({
              success: "Stopped execution",
              errorHeader: "Couldn't stop the execution",
              then: () => setStopping(false),
            }),
          )
        }
      >
        {`Execution ${execution.name} will be aborted and stops at its current step.`}
      </ConfirmModal>
      {rerunning && (
        <StartExecutionModal
          machineArn={machineArn}
          initialInput={execution.input && reformatJson(execution.input)}
          onDismiss={() => setRerunning(false)}
        />
      )}
    </div>
  );
}

export function ExecutionDetail() {
  const [searchParams] = useSearchParams();
  const arn = searchParams.get(SEARCH_PARAMS.arn) ?? "";
  const details = useExecution(arn);
  const machine = stateMachineOfExecutionArn(arn);

  useHelpPanel(StepFunctionsHelp);
  useBreadcrumbs([
    ...stateMachineCrumbs(machine),
    {
      text: details.data?.name ?? "",
      href: stepfunctionsRoutes.execution(arn),
    },
  ]);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isExecutionMissing(details.error),
    title: "Execution not found",
    backHref: machine
      ? stepfunctionsRoutes.stateMachine(machine)
      : stepfunctionsRoutes.stateMachines,
    backText: machine ? "View state machine" : "View state machines",
  });
  if (state || !details.data) return state;

  return <ExecutionView key={arn} execution={details.data} />;
}
