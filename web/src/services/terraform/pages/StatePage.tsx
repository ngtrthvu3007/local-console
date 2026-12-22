import { useState } from "react";
import { useParams } from "react-router";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { s3Routes } from "@localconsole/core/s3";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import {
  ENCRYPTED_STATE_MESSAGE,
  lockKeyOf,
  STATE_NOT_FOUND_MESSAGE,
  terraformRoutes,
} from "@localconsole/core/terraform";
import { ForceUnlockModal } from "../components/ForceUnlockModal.tsx";
import { OutputsTable, ResourcesTable } from "../components/ResourcesTable.tsx";
import { useStateDetail } from "../hooks/useTerraform.ts";
import { TerraformHelp } from "../help.tsx";
import { lockSummary } from "../lockAge.ts";
import { stateCrumbs } from "../routes.ts";

const LOCK_HINT =
  "A DynamoDB table lock (dynamodb_table) isn't shown here: only S3 lock files are.";

export function StatePage() {
  const params = useParams();
  const bucket = params.bucket ?? "";
  const key = params.key ?? "";
  useBreadcrumbs(stateCrumbs(bucket, key));
  useHelpPanel(TerraformHelp);
  const query = useStateDetail(bucket, key);
  const follow = useFollow();
  const { ref, compact } = useIsCompact();
  const [unlocking, setUnlocking] = useState(false);
  const detail = query.data;

  const early = pageState(query, {
    ready: Boolean(detail),
    notFound: query.error?.message === STATE_NOT_FOUND_MESSAGE,
    title: STATE_NOT_FOUND_MESSAGE,
    backHref: terraformRoutes.states,
    backText: "Back to states",
  });
  if (early || !detail) return early;

  const { lock, lockError, state } = detail;
  const parsed = state && !state.encrypted ? state : undefined;
  const resources = parsed?.resources ?? [];

  return (
    <div ref={ref}>
      <ContentLayout
        header={
          <Header
            variant='h1'
            description={[
              bucket,
              `Workspace ${detail.workspace}`,
              parsed && `Terraform ${parsed.terraformVersion}`,
            ]
              .filter(Boolean)
              .join(DETAIL_SEPARATOR)}
            actions={<ActionBar compact={compact} actions={[refreshAction(query)]} />}
          >
            {key}
          </Header>
        }
      >
        <SpaceBetween size='l'>
          {lock && (
            <Alert
              type='warning'
              header='State is locked'
              action={<Button onClick={() => setUnlocking(true)}>Force unlock</Button>}
            >
              {lockSummary(lock)}
            </Alert>
          )}
          {lockError && (
            <Alert
              type='warning'
              header='This lock file is broken and blocks Terraform'
              action={
                <Button href={s3Routes.object(bucket, lockKeyOf(key))} onFollow={follow}>
                  Open lock file
                </Button>
              }
            >
              {lockError}
            </Alert>
          )}
          {state?.encrypted && <Alert type='info'>{ENCRYPTED_STATE_MESSAGE}</Alert>}
          {parsed && (
            <SpaceBetween size='l'>
              <ResourcesTable
                title='Resources'
                rows={resources.filter((row) => row.mode === "managed")}
                showRegion
              />
              <ResourcesTable
                title='Data sources'
                rows={resources.filter((row) => row.mode === "data")}
                showRegion={false}
              />
              <OutputsTable outputs={parsed.outputs} />
            </SpaceBetween>
          )}
          <Box color='text-body-secondary'>{LOCK_HINT}</Box>
        </SpaceBetween>
        {unlocking && lock && (
          <ForceUnlockModal
            key={lock.id}
            bucket={bucket}
            stateKey={key}
            lock={lock}
            onDismiss={() => setUnlocking(false)}
            onDone={() => setUnlocking(false)}
          />
        )}
      </ContentLayout>
    </div>
  );
}
