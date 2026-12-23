import { useState } from "react";
import type { GraphqlApi } from "@aws-sdk/client-appsync";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { LIST_SEPARATOR, NOT_AVAILABLE } from "@localconsole/core/shared";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { FormInput } from "@shared/components/form/FormFields.tsx";
import { FormModal } from "@shared/components/form/FormModal.tsx";
import { TwoLineCell } from "@shared/components/ResponsiveTable.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { notifyOutcome } from "@shared/hooks/useNotify.ts";
import { useZodForm } from "@shared/hooks/useZodForm.ts";
import { UserPoolLink } from "../../cognito/components/UserPoolLink.tsx";
import { TargetResource } from "../../eventbridge/components/TargetResource.tsx";
import {
  AUTHORIZATION_LOCKED,
  authLabel,
  authTypesOf,
  baseUpdate,
  lambdaAuthorizerOf,
  localEndpoint,
  managedPoolOf,
  EDITABLE_AUTH_TYPES,
  renameSchema,
  isValidKey,
} from "@localconsole/core/appsync";
import { apiSample } from "../codeSamples.ts";
import { useApiKeys } from "../hooks/useApiKeys.ts";
import { useUpdateApi } from "../hooks/useApis.ts";
import { ApiKeysTable } from "./ApiKeysTable.tsx";
import { AuthorizationModal } from "./AuthorizationModal.tsx";

const DETAILS_COLUMNS = 2;

function RenameModal({ api, onDismiss }: { api: GraphqlApi; onDismiss: () => void }) {
  const update = useUpdateApi();
  const form = useZodForm(renameSchema, { name: api.name ?? "" });

  const submit = form.handleSubmit(({ name }) =>
    update.mutate(
      { ...baseUpdate(api), name },
      notifyOutcome({
        success: `Renamed to ${name}`,
        errorHeader: "Couldn't rename",
        then: onDismiss,
      }),
    ),
  );

  return (
    <FormModal
      header='Edit details'
      actionText='Save'
      loading={update.isPending}
      onSubmit={submit}
      onDismiss={onDismiss}
    >
      <FormInput control={form.control} name='name' label='Name' autoFocus />
    </FormModal>
  );
}

export function SettingsTab({ api, compact }: { api: GraphqlApi; compact: boolean }) {
  const { flociPublicUrl } = useLoadedConfig();
  const keys = useApiKeys(api.apiId ?? "");
  const [editing, setEditing] = useState<"details" | "authorization" | null>(null);
  const graphqlUri = api.uris?.GRAPHQL ?? "";
  const endpoint = graphqlUri ? localEndpoint(flociPublicUrl, graphqlUri) : "";
  const poolId = managedPoolOf(api);
  const authorizerArn = lambdaAuthorizerOf(api);
  const callable = authTypesOf(api);
  const authEditable = EDITABLE_AUTH_TYPES.includes(api.authenticationType ?? "");
  const firstKey = keys.data?.find((key) => isValidKey(key, Date.now()))?.id;

  return (
    <SpaceBetween size='l'>
      <Container
        header={
          <Header
            variant='h2'
            actions={<Button onClick={() => setEditing("details")}>Edit</Button>}
          >
            Details
          </Header>
        }
      >
        <DetailPairs
          columns={compact ? 1 : DETAILS_COLUMNS}
          items={[
            { label: "Name", value: api.name },
            { label: "API ID", value: copyable(api.apiId) },
          ]}
          wideItems={[
            { label: "ARN", value: copyable(api.arn) },
            {
              label: "GraphQL endpoint",
              value: (
                <TwoLineCell
                  primary={copyable(endpoint)}
                  secondary={`Inside the same compose: ${graphqlUri}`}
                />
              ),
            },
          ]}
        />
      </Container>
      <Container
        header={
          <Header
            variant='h2'
            actions={
              <Button
                disabled={!authEditable}
                disabledReason={AUTHORIZATION_LOCKED}
                onClick={() => setEditing("authorization")}
              >
                Edit
              </Button>
            }
          >
            Authorization
          </Header>
        }
      >
        <KeyValuePairs
          columns={compact ? 1 : DETAILS_COLUMNS}
          items={[
            { label: "Default", value: authLabel(api.authenticationType) },
            {
              label: "Additional",
              value:
                (api.additionalAuthenticationProviders ?? [])
                  .map((provider) => authLabel(provider.authenticationType))
                  .join(LIST_SEPARATOR) || NOT_AVAILABLE,
            },
            ...(authorizerArn
              ? [{ label: "Lambda authorizer", value: <TargetResource arn={authorizerArn} /> }]
              : []),
            ...(poolId ? [{ label: "User pool", value: <UserPoolLink poolId={poolId} /> }] : []),
          ]}
        />
      </Container>
      <ApiKeysTable apiId={api.apiId ?? ""} compact={compact} />
      <ConnectCard sample={apiSample({ endpoint, authType: callable[0], apiKey: firstKey })} />
      {editing === "details" && <RenameModal api={api} onDismiss={() => setEditing(null)} />}
      {editing === "authorization" && (
        <AuthorizationModal api={api} onDismiss={() => setEditing(null)} />
      )}
    </SpaceBetween>
  );
}
