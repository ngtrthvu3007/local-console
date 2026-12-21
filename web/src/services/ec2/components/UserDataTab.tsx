import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Box from "@cloudscape-design/components/box";
import { shHighlightIfScript } from "@shared/codeHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { ErrorState } from "@shared/components/TableStates.tsx";
import { useUserData } from "../hooks/useInstances.ts";

const USER_DATA_NOTE =
  "Floci runs user data about 40–80 seconds after the instance starts. Its output is in /var/log/cloud-init-output.log inside the instance. After Stop and Start, user data doesn't run again.";

export function UserDataTab({ instanceId }: { instanceId: string }) {
  const userData = useUserData(instanceId);

  return (
    <Container
      header={
        <Header variant='h2' description={USER_DATA_NOTE}>
          User data
        </Header>
      }
    >
      {userData.isError ? (
        <ErrorState error={userData.error} onRetry={() => userData.refetch()} />
      ) : userData.data === "" ? (
        <Box color='text-body-secondary'>No user data</Box>
      ) : (
        <CodeSnippet code={userData.data} highlight={shHighlightIfScript(userData.data)} wrap />
      )}
    </Container>
  );
}
