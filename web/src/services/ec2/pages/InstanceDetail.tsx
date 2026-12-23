import { useParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { ActionBar, pageState, refreshAction, StackLink, StatusBadge } from "@shared/components";
import { useBreadcrumbs, useHelpPanel, useIsCompact, useTabParam } from "@shared/hooks";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { DetailsTab } from "../components/DetailsTab.tsx";
import { Ec2Help } from "../help.tsx";
import { useInstanceStateActions } from "../components/InstanceStateActions.tsx";
import { UserDataTab } from "../components/UserDataTab.tsx";
import { useImages } from "../hooks/useImages.ts";
import { useInstance } from "../hooks/useInstances.ts";
import { instanceName, stateOf } from "@localconsole/core/ec2";
import { INSTANCE_TABS, ec2Routes } from "@localconsole/core/ec2";
import { INSTANCE_STATE_STYLES } from "../constants.ts";
import { instanceCrumbs } from "../routes.ts";

export function InstanceDetail() {
  const { instanceId: id = "" } = useParams();
  const { ref, compact } = useIsCompact();
  const [tab, setTab] = useTabParam(INSTANCE_TABS, INSTANCE_TABS.details);
  const details = useInstance(id);
  const images = useImages();
  const instance = details.data ?? undefined;
  const stateActions = useInstanceStateActions(instance);

  useBreadcrumbs(instanceCrumbs(id));
  useHelpPanel(Ec2Help);

  const state = pageState(details, {
    ready: Boolean(instance),
    notFound: details.data === null,
    title: `Instance ${id} not found`,
    backHref: ec2Routes.instances,
    backText: "View instances",
  });
  if (state || !instance) return state;

  const image = images.data?.find((candidate) => candidate.ImageId === instance.ImageId);

  const tabs: TabsProps.Tab[] = [
    {
      id: INSTANCE_TABS.details,
      label: "Details",
      content: <DetailsTab instance={instance} image={image} />,
    },
    {
      id: INSTANCE_TABS.userData,
      label: "User data",
      content: <UserDataTab instanceId={id} />,
    },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          <StatusBadge status={stateOf(instance)} styles={INSTANCE_STATE_STYLES} />
          {DETAIL_SEPARATOR}
          {instance.InstanceType}
          <StackLink separated type='AWS::EC2::Instance' physicalId={id} />
        </>
      }
      actions={
        <ActionBar
          compact={compact}
          actions={[refreshAction(details)]}
          menuItems={stateActions.menuItems}
          onMenuItemClick={stateActions.onMenuItemClick}
        />
      }
    >
      {`${instanceName(instance)} (${id})`}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
        {stateActions.modal}
      </ContentLayout>
    </div>
  );
}
