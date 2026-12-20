import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs, { type TabsProps } from "@cloudscape-design/components/tabs";
import { useTabParam } from "@shared/hooks/useTabParam.ts";
import { ActionBar, type BarAction } from "@shared/components/ActionBar.tsx";
import { CopyButton } from "@shared/components/CopyButton.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { StackLink } from "@shared/StackLink.tsx";
import { DeleteBucketModal, EmptyBucketModal } from "../components/BucketModals.tsx";
import { S3Help } from "../help.tsx";
import { ObjectsTab } from "../components/ObjectsTab.tsx";
import { PermissionsTab } from "../components/PermissionsTab.tsx";
import { PropertiesTab } from "../components/PropertiesTab.tsx";
import { s3Uri } from "@localconsole/core/s3";
import { useBucketExists } from "../hooks/useBuckets.ts";
import { BUCKET_TABS, SEARCH_PARAMS, s3Routes } from "@localconsole/core/s3";
import { bucketCrumbs } from "../routes.ts";

const MODALS = { empty: "empty", delete: "delete" } as const;
type ModalId = (typeof MODALS)[keyof typeof MODALS];

export function BucketDetail() {
  const navigate = useNavigate();
  const { ref, compact } = useIsCompact();
  const [modal, setModal] = useState<ModalId | null>(null);
  const closeModal = () => setModal(null);
  const { bucket = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useTabParam(BUCKET_TABS, BUCKET_TABS.objects);
  const prefix = searchParams.get(SEARCH_PARAMS.prefix) ?? "";
  const exists = useBucketExists(bucket);

  useBreadcrumbs(bucketCrumbs(bucket, prefix));
  useHelpPanel(S3Help);

  const openFolder = (nextPrefix: string) =>
    setSearchParams(nextPrefix ? { [SEARCH_PARAMS.prefix]: nextPrefix } : {});
  const state = pageState(exists, {
    ready: exists.data === true,
    notFound: exists.data === false,
    title: `Bucket ${bucket} not found`,
    backHref: s3Routes.buckets,
    backText: "View buckets",
  });
  if (state) return state;

  const uri = s3Uri(bucket, prefix);

  const tabs: TabsProps.Tab[] = [
    {
      id: BUCKET_TABS.objects,
      label: "Objects",
      content: <ObjectsTab bucket={bucket} prefix={prefix} onOpenFolder={openFolder} />,
    },
    { id: BUCKET_TABS.properties, label: "Properties", content: <PropertiesTab bucket={bucket} /> },
    {
      id: BUCKET_TABS.permissions,
      label: "Permissions",
      content: <PermissionsTab bucket={bucket} />,
    },
  ];

  const barActions: BarAction[] = [
    { id: MODALS.empty, text: "Empty", onClick: () => setModal(MODALS.empty) },
    { id: MODALS.delete, text: "Delete", onClick: () => setModal(MODALS.delete) },
  ];

  const header = (
    <Header
      variant='h1'
      description={
        <>
          {uri}
          <StackLink separated type='AWS::S3::Bucket' physicalId={bucket} />
        </>
      }
      actions={
        <SpaceBetween direction='horizontal' size='xs'>
          <CopyButton label='Copy S3 URI' text={uri} />
          <ActionBar compact={compact} actions={barActions} />
        </SpaceBetween>
      }
    >
      {bucket}
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <Tabs activeTabId={tab} tabs={tabs} onChange={({ detail }) => setTab(detail.activeTabId)} />
      </ContentLayout>
      <EmptyBucketModal bucket={bucket} visible={modal === MODALS.empty} onDismiss={closeModal} />
      <DeleteBucketModal
        bucket={bucket}
        visible={modal === MODALS.delete}
        onDismiss={closeModal}
        onDone={() => navigate(s3Routes.buckets)}
      />
    </div>
  );
}
