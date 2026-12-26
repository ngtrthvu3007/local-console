import { useState } from "react";
import {
  EmailSendingAccountType,
  type UserPoolType,
} from "@aws-sdk/client-cognito-identity-provider";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { copyable, DetailPairs } from "@shared/components";
import { EmptyState, Table } from "@shared/components/table";
import { useFollow, useIsCompact, useLoadedConfig } from "@shared/hooks";
import { NOT_AVAILABLE, errorMessage, formatDate, pluralize } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { sesRoutes } from "@localconsole/core/ses";
import {
  wellKnownUrl,
  COGNITO_DEFAULT_SENDER,
  DEFAULT_SIGN_IN_LABEL,
  MFA_LABELS,
  SES_IDENTITY_PREFIX,
  WELL_KNOWN_PATHS,
  ISSUER_NOTE,
  customAttributesOf,
} from "@localconsole/core/cognito";
import { usePoolIssuer } from "../hooks/usePools.ts";
import { EditEmailModal } from "./EditEmailModal.tsx";
import { AddCustomAttributesModal } from "./AddCustomAttributesModal.tsx";

const GENERAL_COLUMNS = 3;
const PASSWORD_COLUMNS = 3;
const EMAIL_COLUMNS = 2;

const yesNo = (value?: boolean) => (value ? "Yes" : "No");

export function DetailsTab({ pool }: { pool: UserPoolType }) {
  const { flociPublicUrl, flociInternalUrl } = useLoadedConfig();
  const follow = useFollow();
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const [editingEmail, setEditingEmail] = useState(false);
  const [addingAttributes, setAddingAttributes] = useState(false);
  const poolId = pool.Id ?? "";
  const issuer = usePoolIssuer(poolId);
  // No policy means the values are unknown: show NOT_AVAILABLE rather than a made-up "No"
  const policy = pool.Policies?.PasswordPolicy;

  const generalItems: KeyValuePairsProps.Item[] = [
    { label: "Pool ID", value: copyable(poolId) },
    {
      label: "Sign-in with",
      value:
        [...(pool.UsernameAttributes ?? []), ...(pool.AliasAttributes ?? [])].join(", ") ||
        DEFAULT_SIGN_IN_LABEL,
    },
    {
      label: "Auto-verified attributes",
      value: pool.AutoVerifiedAttributes?.join(", ") || NOT_AVAILABLE,
    },
    { label: "Created", value: formatDate(pool.CreationDate) },
  ];

  const endpointItems: KeyValuePairsProps.Item[] = [
    {
      label: "Issuer",
      value: issuer.data ? (
        copyable(issuer.data)
      ) : (
        <StatusIndicator type={issuer.isError ? "error" : "loading"}>
          {issuer.isError ? errorMessage(issuer.error) : "Loading"}
        </StatusIndicator>
      ),
    },
    ...Object.entries({
      "JWKS URL": WELL_KNOWN_PATHS.jwks,
      "OpenID configuration URL": WELL_KNOWN_PATHS.openidConfiguration,
    }).map(([title, path]) => ({
      type: "group" as const,
      title,
      items: [
        {
          label: "From your machine",
          value: copyable(wellKnownUrl(flociPublicUrl, poolId, path)),
        },
        {
          label: "From a container in compose",
          value: copyable(wellKnownUrl(flociInternalUrl, poolId, path)),
        },
      ],
    })),
  ];

  const passwordItems: KeyValuePairsProps.Item[] = [
    { label: "Minimum length", value: policy?.MinimumLength ?? NOT_AVAILABLE },
    { label: "Uppercase letters", value: policy ? yesNo(policy.RequireUppercase) : NOT_AVAILABLE },
    { label: "Lowercase letters", value: policy ? yesNo(policy.RequireLowercase) : NOT_AVAILABLE },
    { label: "Numbers", value: policy ? yesNo(policy.RequireNumbers) : NOT_AVAILABLE },
    { label: "Special characters", value: policy ? yesNo(policy.RequireSymbols) : NOT_AVAILABLE },
    {
      label: "Temporary password validity",
      value:
        policy?.TemporaryPasswordValidityDays === undefined
          ? NOT_AVAILABLE
          : pluralize(policy.TemporaryPasswordValidityDays, "day"),
    },
  ];

  const email = pool.EmailConfiguration;
  const identity = email?.SourceArn?.split(SES_IDENTITY_PREFIX)[1];

  const emailItems: KeyValuePairsProps.Item[] =
    email?.EmailSendingAccount === EmailSendingAccountType.DEVELOPER
      ? [
          {
            label: "SES identity",
            value: identity ? (
              <Link href={sesRoutes.identities} onFollow={follow}>
                {identity}
              </Link>
            ) : (
              NOT_AVAILABLE
            ),
          },
          { label: "From", value: email.From ?? NOT_AVAILABLE },
        ]
      : [
          { label: "Sending account", value: "Cognito default" },
          { label: "From", value: COGNITO_DEFAULT_SENDER },
        ];

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>General</Header>}>
          <DetailPairs
            columns={compact ? 1 : GENERAL_COLUMNS}
            wideItems={[{ label: "ARN", value: copyable(pool.Arn) }]}
            items={generalItems}
          />
        </Container>
        <Table
          items={customAttributesOf(pool)}
          columnDefinitions={[
            {
              id: "name",
              header: "Name",
              isRowHeader: true,
              cell: (attribute) => attribute.Name ?? NOT_AVAILABLE,
            },
            {
              id: "type",
              header: "Type",
              cell: (attribute) => attribute.AttributeDataType ?? NOT_AVAILABLE,
            },
            { id: "mutable", header: "Mutable", cell: (attribute) => yesNo(attribute.Mutable) },
          ]}
          empty={<EmptyState title='No custom attributes' />}
          header={
            <Header
              variant='h2'
              actions={<Button onClick={() => setAddingAttributes(true)}>Add</Button>}
            >
              Custom attributes
            </Header>
          }
        />
        <Container header={<Header variant='h2'>Endpoints</Header>}>
          <SpaceBetween size='m'>
            <KeyValuePairs columns={1} items={endpointItems} />
            <Box color='text-body-secondary'>
              {ISSUER_NOTE.beforeHost}
              <code>{ISSUER_NOTE.host}</code>
              {ISSUER_NOTE.beforeClaim}
              <code>{ISSUER_NOTE.claim}</code>
              {ISSUER_NOTE.afterClaim}
            </Box>
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>Password</Header>}>
          <KeyValuePairs columns={compact ? 1 : PASSWORD_COLUMNS} items={passwordItems} />
        </Container>
        <Container header={<Header variant='h2'>MFA</Header>}>
          <KeyValuePairs
            columns={1}
            items={[
              {
                label: "MFA",
                value: pool.MfaConfiguration ? MFA_LABELS[pool.MfaConfiguration] : NOT_AVAILABLE,
              },
            ]}
          />
        </Container>
        <Container
          header={
            <Header
              variant='h2'
              actions={<Button onClick={() => setEditingEmail(true)}>Edit</Button>}
            >
              Email
            </Header>
          }
        >
          <KeyValuePairs columns={compact ? 1 : EMAIL_COLUMNS} items={emailItems} />
        </Container>
      </SpaceBetween>
      {editingEmail && (
        <EditEmailModal pool={pool} poolId={poolId} onDismiss={() => setEditingEmail(false)} />
      )}
      {addingAttributes && (
        <AddCustomAttributesModal poolId={poolId} onDismiss={() => setAddingAttributes(false)} />
      )}
    </div>
  );
}
