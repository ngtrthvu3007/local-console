import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { DescribeSecretResponse } from "@aws-sdk/client-secrets-manager";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { ActionBar, refreshAction } from "@shared/components/ActionBar.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { isNotFoundError, NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { EditDescriptionModal } from "@shared/components/EditDescriptionModal.tsx";
import { pageState } from "@shared/components/PageState.tsx";
import { useBreadcrumbs } from "@shared/hooks/useBreadcrumbs.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { StackLink } from "@shared/StackLink.tsx";
import { secretSample } from "../codeSamples.ts";
import { SecretsManagerHelp } from "../help.tsx";
import { DeleteSecretModal } from "../components/DeleteSecretModal.tsx";
import { RotationSection } from "../components/RotationSection.tsx";
import { SecretValue } from "../components/SecretValue.tsx";
import { useSecret, useUpdateDescription } from "../hooks/useSecrets.ts";
import { KeyLink } from "../../kms/components/KeyLink.tsx";
import { defaultKeyLabel } from "@localconsole/core/kms";
import {
  SCHEDULED_FOR_DELETION,
  SECRETS_KEY_SERVICE,
  SEARCH_PARAMS,
  secretsRoutes,
} from "@localconsole/core/secretsmanager";
import { secretCrumbs } from "../routes.ts";

const MODALS = { description: "description", delete: "delete" } as const;
type ModalId = (typeof MODALS)[keyof typeof MODALS];

interface ViewProps {
  name: string;
  secret: DescribeSecretResponse;
  query: ReturnType<typeof useSecret>;
}

function SecretView({ name, secret, query }: ViewProps) {
  const { ref, compact } = useIsCompact();
  const navigate = useNavigate();
  const [modal, setModal] = useState<ModalId | null>(null);
  const closeModal = () => setModal(null);
  const updateDescription = useUpdateDescription(name);
  const arn = secret.ARN ?? "";

  const header = (
    <Header
      variant='h1'
      description={<StackLink type='AWS::SecretsManager::Secret' physicalId={arn} />}
      actions={
        <ActionBar
          compact={compact}
          actions={[
            refreshAction(query),
            { id: MODALS.delete, text: "Delete", onClick: () => setModal(MODALS.delete) },
          ]}
        />
      }
    >
      {name}
    </Header>
  );

  const detailsHeader = (
    <Header
      variant='h2'
      actions={<Button onClick={() => setModal(MODALS.description)}>Edit description</Button>}
    >
      Secret details
    </Header>
  );

  return (
    <div ref={ref}>
      <ContentLayout header={header}>
        <SpaceBetween size='l'>
          <Container header={detailsHeader}>
            <DetailPairs
              columns={3}
              wideItems={[{ label: "ARN", value: copyable(arn) }]}
              items={[
                { label: "Description", value: secret.Description || NOT_AVAILABLE },
                { label: "Last changed", value: formatDate(secret.LastChangedDate) },
                {
                  label: "Encryption",
                  value: secret.KmsKeyId ? (
                    <KeyLink value={secret.KmsKeyId} />
                  ) : (
                    defaultKeyLabel(SECRETS_KEY_SERVICE)
                  ),
                },
              ]}
            />
          </Container>
          <SecretValue name={name} />
          <RotationSection name={name} secret={secret} />
          <ConnectCard sample={secretSample(name)} />
        </SpaceBetween>
        {modal === MODALS.description && (
          <EditDescriptionModal
            name={name}
            description={secret.Description ?? ""}
            update={updateDescription}
            onDismiss={closeModal}
          />
        )}
        {modal === MODALS.delete && (
          <DeleteSecretModal
            name={name}
            onDismiss={closeModal}
            onDone={() => navigate(secretsRoutes.secrets)}
          />
        )}
      </ContentLayout>
    </div>
  );
}

export function SecretDetail() {
  const [searchParams] = useSearchParams();
  const name = searchParams.get(SEARCH_PARAMS.name) ?? "";
  const details = useSecret(name);

  useBreadcrumbs(secretCrumbs(name));
  useHelpPanel(SecretsManagerHelp);

  const state = pageState(details, {
    ready: Boolean(details.data),
    // Secrets pending deletion are still returned but can't be read or edited: treat as missing
    notFound: isNotFoundError(details.error) || Boolean(details.data?.DeletedDate),
    description: details.data?.DeletedDate ? SCHEDULED_FOR_DELETION : undefined,
    title: `Secret ${name} not found`,
    backHref: secretsRoutes.secrets,
    backText: "View secrets",
  });
  if (state || !details.data) return state;

  return <SecretView name={name} secret={details.data} query={details} />;
}
