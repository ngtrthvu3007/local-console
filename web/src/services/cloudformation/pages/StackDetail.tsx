import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { Stack } from "@aws-sdk/client-cloudformation";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { DETAIL_SEPARATOR, formatDate, pluralize } from "@localconsole/core/shared";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { DeleteStackModal } from "../components/DeleteStackModal.tsx";
import { CloudFormationHelp } from "../help.tsx";
import { EventsTab } from "../components/EventsTab.tsx";
import { OutputsTab } from "../components/OutputsTab.tsx";
import { PhysicalIdLink, ResourcesTab } from "../components/ResourcesTab.tsx";
import { StackStatus } from "../components/StackStatus.tsx";
import {
  DELETE_FAILED_STATUS,
  REVIEW_IN_PROGRESS_STATUS,
  isStackMissing,
  editLockReason,
  isRunning,
  latestReasons,
  stubbedResources,
  STACK_TABS,
  cloudformationRoutes,
  DELETE_FAILED_HINT,
  deleteFailures,
} from "@localconsole/core/cloudformation";
import {
  useStack,
  useStackDescription,
  useStackEvents,
  useStackResources,
} from "../hooks/useStacks.ts";
import { stackCrumbs } from "../routes.ts";

function StubAlert({ stack, running }: { stack: string; running: boolean }) {
  const events = useStackEvents(stack, running);
  const resources = useStackResources(stack, running);

  const stubbed = useMemo(
    () => stubbedResources(resources.data ?? [], latestReasons(events.data ?? [])),
    [events.data, resources.data],
  );

  if (!stubbed.length) return null;

  return (
    <Alert type='warning'>
      {pluralize(stubbed.length, "resource")} stubbed by Floci, nothing was created for them:{" "}
      {stubbed.map((r) => `${r.LogicalResourceId} (${r.ResourceType})`).join(", ")}
    </Alert>
  );
}

function DeleteFailedAlert({ stack }: { stack: string }) {
  const events = useStackEvents(stack, false);
  const resources = useStackResources(stack, false);
  const failed = useMemo(
    () => deleteFailures(resources.data ?? [], events.data ?? []),
    [resources.data, events.data],
  );

  return (
    <Alert type='error'>
      {DELETE_FAILED_HINT}
      {failed.length > 0 && (
        <ul>
          {failed.map(
            ({
              LogicalResourceId: logicalId = "",
              PhysicalResourceId: id = "",
              ResourceType,
              reason,
            }) => (
              <li key={logicalId}>
                <PhysicalIdLink type={ResourceType} id={id} /> ({logicalId})
                {reason && `: ${reason}`}
              </li>
            ),
          )}
        </ul>
      )}
    </Alert>
  );
}

function StackView({ stack, query }: { stack: Stack; query: ReturnType<typeof useStack> }) {
  const { ref, compact } = useIsCompact();
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam(STACK_TABS, STACK_TABS.events);
  const [deleting, setDeleting] = useState(false);
  const name = stack.StackName ?? "";
  const running = isRunning(stack.StackStatus);
  const description = useStackDescription(name);
  const resources = useStackResources(name, running);
  const lockReason = editLockReason(stack, resources.data);

  const tabs: TabsProps.Tab[] = [
    {
      id: STACK_TABS.events,
      label: "Events",
      content: <EventsTab stack={name} running={running} />,
    },
    {
      id: STACK_TABS.resources,
      label: "Resources",
      content: <ResourcesTab stack={name} running={running} />,
    },
    {
      id: STACK_TABS.outputs,
      label: "Outputs",
      content: <OutputsTab outputs={stack.Outputs ?? []} />,
    },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          <StackStatus status={stack.StackStatus} reason={stack.StackStatusReason} />
          <Box variant='span' display='block' color='text-body-secondary'>
            {[
              `Created ${formatDate(stack.CreationTime)}`,
              stack.LastUpdatedTime && `Updated ${formatDate(stack.LastUpdatedTime)}`,
              description.data,
            ]
              .filter(Boolean)
              .join(DETAIL_SEPARATOR)}
          </Box>
        </>
      }
      actions={
        <ActionBar
          compact={compact}
          actions={[
            refreshAction(query),
            { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
            {
              id: "edit",
              text: "Edit template",
              primary: true,
              href: cloudformationRoutes.editStack(name),
              disabled: Boolean(lockReason),
              disabledReason: lockReason,
            },
          ]}
        />
      }
    >
      {name}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <SpaceBetween size='l'>
          {stack.StackStatus === REVIEW_IN_PROGRESS_STATUS && (
            <Alert type='info'>
              This stack has a change set that nobody executed yet, so it has no resources.
            </Alert>
          )}
          {stack.StackStatus === DELETE_FAILED_STATUS && <DeleteFailedAlert stack={name} />}
          <StubAlert stack={name} running={running} />
          <Tabs
            activeTabId={tab}
            tabs={tabs}
            onChange={({ detail }) => setTab(detail.activeTabId)}
          />
        </SpaceBetween>
      </ContentLayout>
      {deleting && (
        <DeleteStackModal
          stack={name}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(cloudformationRoutes.stacks)}
        />
      )}
    </div>
  );
}

export function StackDetail() {
  const { stack: name = "" } = useParams();
  const details = useStack(name);

  useBreadcrumbs(stackCrumbs(name));
  useHelpPanel(CloudFormationHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    notFound: details.isError && isStackMissing(details.error),
    title: `Stack ${name} not found`,
    backHref: cloudformationRoutes.stacks,
    backText: "View stacks",
  });

  if (state || !details.data) return state;

  return <StackView stack={details.data} query={details} />;
}
