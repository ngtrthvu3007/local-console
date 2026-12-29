import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Tabs from "@cloudscape-design/components/tabs";
import {
  ActionBar,
  type BarAction,
  copyable,
  DetailPairs,
  pageState,
  refreshAction,
  StackLink,
} from "@shared/components";
import { ConnectCard } from "@shared/components/code";
import { useBreadcrumbs, useHelpPanel, useIsCompact, useTabParam } from "@shared/hooks";
import { formatDate, LIST_SEPARATOR, NOT_AVAILABLE } from "@localconsole/core/shared";
import { DISTANCE_METRICS, INDEX_TABS, s3vectorsRoutes } from "@localconsole/core/s3vectors";
import { vectorSample } from "../codeSamples.ts";
import { DeleteIndexesModal } from "../components/DeleteIndexesModal.tsx";
import { VectorsTab } from "../components/VectorsTab.tsx";
import { S3VectorsHelp } from "../help.tsx";
import { useIndex } from "../hooks/useIndexes.ts";
import { vectorBucketCrumbs } from "../routes.ts";

const DETAILS_COLUMNS = 4;

export function IndexDetail() {
  const { bucket = "", index: name = "" } = useParams();
  const indexRef = { bucket, index: name };
  const { ref, compact } = useIsCompact();
  const navigate = useNavigate();
  const [tab, setTab] = useTabParam(INDEX_TABS, INDEX_TABS.vectors);
  const details = useIndex(indexRef);
  const index = details.data;
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbs([
    ...vectorBucketCrumbs(bucket),
    { text: name, href: s3vectorsRoutes.index(bucket, name) },
  ]);
  useHelpPanel(S3VectorsHelp);

  const state = pageState(details, {
    ready: Boolean(index),
    notFound: details.data === null,
    title: `Index ${name} not found`,
    backHref: s3vectorsRoutes.bucket(bucket),
    backText: `View ${bucket}`,
  });
  if (state || !index) return state;

  const { indexArn, dimension = 0, distanceMetric, metadataConfiguration, creationTime } = index;

  const barActions: BarAction[] = [
    refreshAction(details),
    { id: "delete", text: "Delete", onClick: () => setDeleting(true) },
  ];

  return (
    <div ref={ref}>
      <ContentLayout
        header={
          <Header
            variant='h1'
            description={<StackLink type='AWS::S3Vectors::Index' physicalId={indexArn ?? ""} />}
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            {name}
          </Header>
        }
      >
        <SpaceBetween size='l'>
          <Container header={<Header variant='h2'>Details</Header>}>
            <DetailPairs
              columns={DETAILS_COLUMNS}
              wideItems={[{ label: "ARN", value: copyable(indexArn) }]}
              items={[
                { label: "Dimension", value: dimension },
                {
                  label: "Distance metric",
                  value: distanceMetric ? DISTANCE_METRICS[distanceMetric] : NOT_AVAILABLE,
                },
                {
                  label: "Non-filterable keys",
                  value:
                    metadataConfiguration?.nonFilterableMetadataKeys?.join(LIST_SEPARATOR) ||
                    NOT_AVAILABLE,
                },
                { label: "Created", value: formatDate(creationTime) },
              ]}
            />
          </Container>
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              {
                id: INDEX_TABS.vectors,
                label: "Vectors",
                content: <VectorsTab index={indexRef} />,
              },
              {
                id: INDEX_TABS.connect,
                label: "Connect your app",
                content: <ConnectCard sample={vectorSample({ ...indexRef, dimension })} />,
              },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>
      {deleting && (
        <DeleteIndexesModal
          bucket={bucket}
          indexes={[name]}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(s3vectorsRoutes.bucket(bucket))}
        />
      )}
    </div>
  );
}
