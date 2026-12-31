import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { ActionBar, type BarAction, pageState, StackLink } from "@shared/components";
import { ConnectCard } from "@shared/components/code";
import { useBreadcrumbs, useHelpPanel, useIsCompact, useTabParam } from "@shared/hooks";
import { copyToClipboard } from "@shared/clipboard.ts";
import { DETAIL_SEPARATOR, formatDate } from "@localconsole/core/shared";
import { stateMachineSample } from "../codeSamples.ts";
import { StepFunctionsHelp } from "../help.tsx";
import { LogGroupLink } from "../../logs/components/LogGroupLink.tsx";
import { DefinitionTab } from "../components/DefinitionTab.tsx";
import { DeleteStateMachineModal } from "../components/DeleteStateMachineModal.tsx";
import { ExecutionsTab } from "../components/ExecutionsTab.tsx";
import { StartExecutionModal } from "../components/StartExecutionModal.tsx";
import { STATE_MACHINE_TYPE_LABELS } from "../constants.ts";
import {
  isStateMachineMissing,
  type StateMachineDetails,
  STATE_MACHINE_TABS,
  stepfunctionsRoutes,
} from "@localconsole/core/stepfunctions";
import { useStateMachine } from "../hooks/useStateMachines.ts";
import { stateMachineCrumbs } from "../routes.ts";

const NO_EXECUTION_LOGS = "(Floci doesn't write execution logs)";

function StateMachineView({ machine }: { machine: StateMachineDetails }) {
  const navigate = useNavigate();
  const { ref, compact } = useIsCompact();
  const [tab, setTab] = useTabParam(STATE_MACHINE_TABS, STATE_MACHINE_TABS.executions);
  const [starting, setStarting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const tabs: TabsProps.Tab[] = [
    {
      id: STATE_MACHINE_TABS.executions,
      label: "Executions",
      content: <ExecutionsTab machineArn={machine.arn} />,
    },
    {
      id: STATE_MACHINE_TABS.definition,
      label: "Definition",
      content: (
        <SpaceBetween size='l'>
          <DefinitionTab definition={machine.definition} />
          <ConnectCard sample={stateMachineSample(machine)} />
        </SpaceBetween>
      ),
    },
  ];

  const barActions: BarAction[] = [
    { id: "edit", text: "Edit", href: stepfunctionsRoutes.editStateMachine(machine.name) },
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
    {
      id: "start",
      text: "Start execution",
      primary: true,
      onClick: () => setStarting(true),
    },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          {[
            STATE_MACHINE_TYPE_LABELS[machine.type],
            `Created ${formatDate(machine.createdAt)}`,
          ].join(DETAIL_SEPARATOR)}
          {machine.logGroup && (
            <>
              {DETAIL_SEPARATOR}Log group: <LogGroupLink name={machine.logGroup} />{" "}
              {NO_EXECUTION_LOGS}
            </>
          )}
          <StackLink separated type='AWS::StepFunctions::StateMachine' physicalId={machine.arn} />
        </>
      }
      actions={
        <ActionBar
          compact={compact}
          actions={barActions}
          menuItems={[{ id: "copy", text: "Copy ARN" }]}
          onMenuItemClick={() => copyToClipboard(machine.arn, "ARN")}
        />
      }
    >
      {machine.name}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
      </ContentLayout>
      {starting && (
        <StartExecutionModal machineArn={machine.arn} onDismiss={() => setStarting(false)} />
      )}
      {deleting && (
        <DeleteStateMachineModal
          machine={machine}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(stepfunctionsRoutes.stateMachines)}
        />
      )}
    </div>
  );
}

export function StateMachineDetail() {
  const { name = "" } = useParams();
  const details = useStateMachine(name);

  useBreadcrumbs(stateMachineCrumbs(name));
  useHelpPanel(StepFunctionsHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isStateMachineMissing(details.error),
    title: `State machine ${name} not found`,
    backHref: stepfunctionsRoutes.stateMachines,
    backText: "View state machines",
  });
  if (state || !details.data) return state;

  return <StateMachineView machine={details.data} />;
}
