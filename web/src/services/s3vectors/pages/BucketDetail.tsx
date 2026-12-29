import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  ActionBar,
  type BarAction,
  copyable,
  pageState,
  refreshAction,
  StackLink,
} from "@shared/components";
import { useBreadcrumbs, useHelpPanel, useIsCompact } from "@shared/hooks";
import { formatDate } from "@localconsole/core/shared";
import { s3vectorsRoutes } from "@localconsole/core/s3vectors";
import { DeleteBucketsModal } from "../components/DeleteBucketsModal.tsx";
import { IndexesTable } from "../components/IndexesTable.tsx";
import { S3VectorsHelp } from "../help.tsx";
import { useVectorBucket } from "../hooks/useVectorBuckets.ts";
import { vectorBucketCrumbs } from "../routes.ts";

export function BucketDetail() {
  const { bucket: name = "" } = useParams();
  const { ref, compact } = useIsCompact();
  const navigate = useNavigate();
  const details = useVectorBucket(name);
  const bucket = details.data;
  const [deleting, setDeleting] = useState(false);

  useBreadcrumbs(vectorBucketCrumbs(name));
  useHelpPanel(S3VectorsHelp);

  const state = pageState(details, {
    ready: Boolean(bucket),
    notFound: details.data === null,
    title: `Vector bucket ${name} not found`,
    backHref: s3vectorsRoutes.buckets,
    backText: "View vector buckets",
  });
  if (state || !bucket) return state;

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
            description={
              <StackLink
                type='AWS::S3Vectors::VectorBucket'
                physicalId={bucket.vectorBucketArn ?? ""}
              />
            }
            actions={<ActionBar compact={compact} actions={barActions} />}
          >
            {name}
          </Header>
        }
      >
        <SpaceBetween size='l'>
          <Container header={<Header variant='h2'>Details</Header>}>
            <KeyValuePairs
              items={[
                { label: "ARN", value: copyable(bucket.vectorBucketArn) },
                { label: "Created", value: formatDate(bucket.creationTime) },
              ]}
            />
          </Container>
          <IndexesTable bucket={name} compact={compact} />
        </SpaceBetween>
      </ContentLayout>
      {deleting && (
        <DeleteBucketsModal
          buckets={[name]}
          onDismiss={() => setDeleting(false)}
          onDone={() => navigate(s3vectorsRoutes.buckets)}
        />
      )}
    </div>
  );
}
