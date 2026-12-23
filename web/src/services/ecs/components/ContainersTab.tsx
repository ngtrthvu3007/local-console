import type { ContainerDefinition } from "@aws-sdk/client-ecs";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { LIST_SEPARATOR, NOT_AVAILABLE } from "@localconsole/core/shared";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { secretRefOf, AWSLOGS_OPTIONS } from "@localconsole/core/ecs";
import { secretsRoutes } from "@localconsole/core/secretsmanager";
import { ssmRoutes } from "@localconsole/core/ssm";
import { LogGroupLink } from "../../logs/components/LogGroupLink.tsx";

const DETAILS_COLUMNS = 3;

// valueFrom is a secret ARN (optionally with a JSON key) or a parameter name / ARN; the SSM page accepts ARNs too
function SecretSource({ valueFrom }: { valueFrom: string }) {
  const follow = useFollow();
  const ref = secretRefOf(valueFrom);
  const href =
    ref.kind === "secret" ? secretsRoutes.secret(ref.name) : ssmRoutes.parameter(ref.name);
  return (
    <Link href={href} onFollow={follow}>
      {ref.name}
    </Link>
  );
}

function LogsValue({ driver, options }: { driver: string; options: Record<string, string> }) {
  const group = options[AWSLOGS_OPTIONS.group];
  const prefix = options[AWSLOGS_OPTIONS.streamPrefix];
  return (
    <>
      {driver}
      {group && (
        <>
          {LIST_SEPARATOR}
          <LogGroupLink name={group} />
        </>
      )}
      {prefix && LIST_SEPARATOR + prefix}
    </>
  );
}

function ContainerDetails({ container }: { container: ContainerDefinition }) {
  const { logDriver, options = {} } = container.logConfiguration ?? {};
  const secrets = container.secrets ?? [];
  const ports = (container.portMappings ?? []).map(
    (port) => `${port.containerPort}/${port.protocol ?? "tcp"}`,
  );

  return (
    <Container header={<Header variant='h2'>{container.name}</Header>}>
      <DetailPairs
        columns={DETAILS_COLUMNS}
        wideItems={[
          { label: "Image", value: copyable(container.image) },
          {
            label: "Command",
            value: container.command?.length ? (
              <Box variant='code'>{JSON.stringify(container.command)}</Box>
            ) : (
              NOT_AVAILABLE
            ),
          },
        ]}
        items={[
          { label: "Essential", value: container.essential === false ? "No" : "Yes" },
          { label: "Port mappings", value: ports.join(LIST_SEPARATOR) || NOT_AVAILABLE },
          {
            label: "Environment variables",
            value: container.environment?.length ? (
              <Box variant='code'>
                {container.environment.map((env) => (
                  <div key={env.name}>{`${env.name}=${env.value}`}</div>
                ))}
              </Box>
            ) : (
              NOT_AVAILABLE
            ),
          },
          {
            label: "Secrets",
            value: secrets.length ? (
              <SpaceBetween size='xxs'>
                {secrets.map((secret) => (
                  <div key={secret.name}>
                    {secret.name} ← <SecretSource valueFrom={secret.valueFrom ?? ""} />
                  </div>
                ))}
              </SpaceBetween>
            ) : (
              NOT_AVAILABLE
            ),
          },
          {
            label: "Logs",
            value: logDriver ? <LogsValue driver={logDriver} options={options} /> : NOT_AVAILABLE,
          },
        ]}
      />
    </Container>
  );
}

export function ContainersTab({ containers }: { containers: ContainerDefinition[] }) {
  return (
    <SpaceBetween size='l'>
      {containers.map((container) => (
        <ContainerDetails key={container.name} container={container} />
      ))}
    </SpaceBetween>
  );
}
