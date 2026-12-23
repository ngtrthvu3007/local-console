import { useState } from "react";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { EditDescriptionModal } from "@shared/components/EditDescriptionModal.tsx";
import { LIST_SEPARATOR, NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { keySample } from "../codeSamples.ts";
import { KEY_MANAGERS, keyTypeLabel, keyUsageLabel } from "@localconsole/core/kms";
import { useUpdateDescription, type KeyRow } from "../hooks/useKeys.ts";
import { KeyStatus } from "./KeyStatus.tsx";

const DETAILS_COLUMNS = 3;

export function DetailsTab({ row, compact }: { row: KeyRow; compact: boolean }) {
  const [editing, setEditing] = useState(false);
  const { meta } = row;
  const keyId = meta.KeyId ?? "";
  const name = row.aliases[0] ?? keyId;
  const update = useUpdateDescription(keyId);
  const arn = meta.Arn ?? "";
  const customer = meta.KeyManager === KEY_MANAGERS.customer;
  const algorithms = [
    ...(meta.EncryptionAlgorithms ?? []),
    ...(meta.SigningAlgorithms ?? []),
    ...(meta.MacAlgorithms ?? []),
  ];

  const header = (
    <Header
      variant='h2'
      actions={customer && <Button onClick={() => setEditing(true)}>Edit description</Button>}
    >
      Details
    </Header>
  );

  return (
    <SpaceBetween size='l'>
      <Container header={header}>
        <DetailPairs
          columns={compact ? 1 : DETAILS_COLUMNS}
          wideItems={[
            { label: "Key ID", value: copyable(keyId) },
            { label: "ARN", value: copyable(arn) },
          ]}
          items={[
            { label: "Status", value: <KeyStatus meta={meta} /> },
            { label: "Key type", value: keyTypeLabel(meta) },
            { label: "Key usage", value: keyUsageLabel(meta.KeyUsage) },
            { label: "Algorithms", value: algorithms.join(LIST_SEPARATOR) || NOT_AVAILABLE },
            { label: "Origin", value: meta.Origin ?? NOT_AVAILABLE },
            { label: "Created", value: formatDate(meta.CreationDate) },
            { label: "Description", value: meta.Description || NOT_AVAILABLE },
          ]}
        />
      </Container>
      <ConnectCard sample={keySample(meta, name)} />
      {editing && (
        <EditDescriptionModal
          name={name}
          description={meta.Description ?? ""}
          update={update}
          onDismiss={() => setEditing(false)}
        />
      )}
    </SpaceBetween>
  );
}
