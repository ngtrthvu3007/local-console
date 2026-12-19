import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Grid, { type GridProps } from "@cloudscape-design/components/grid";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  BASE_FLOCI_VERSION,
  TESTED_FLOCI_VERSION,
  isNewerFlociVersion,
  isOlderFlociVersion,
} from "@localconsole/core/shared";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFlociStatus } from "@shared/hooks/useFlociStatus.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { CONSOLE_IMAGE, OLDER_FLOCI_IMAGE_TAG } from "@shared/constants.ts";
import { ConnectYourAgent } from "./ConnectYourAgent.tsx";
import { ConnectYourApp } from "./ConnectYourApp.tsx";
import { FlociCard } from "./FlociCard.tsx";
import { HomeHelp } from "./help.tsx";
import { RecentServices } from "./RecentServices.tsx";

const FULL_WIDTH = 12;
const MAIN_COLUMN = 8;
const SIDE_COLUMN = 4;
const OLDER_FLOCI_IMAGE = `${CONSOLE_IMAGE}:${OLDER_FLOCI_IMAGE_TAG}`;

// Grid breakpoints follow the content width (~1110px on a 1440 screen), hence "s"
const TWO_COLUMNS: GridProps.ElementDefinition[] = [
  { colspan: { default: FULL_WIDTH, s: MAIN_COLUMN } },
  { colspan: { default: FULL_WIDTH, s: SIDE_COLUMN } },
];

export function Home() {
  const floci = useFlociStatus();
  const config = useLoadedConfig();
  useHelpPanel(HomeHelp);

  const sublines = {
    checking: "Checking Floci…",
    down: `Floci isn't responding at ${floci.endpoint} · checked ${floci.checkedAt}`,
    running: `Floci ${floci.version ?? ""} at ${config.flociPublicUrl} · checked ${floci.checkedAt}`,
  };

  const refreshButton = <Button iconName='refresh' ariaLabel='Refresh' onClick={floci.refresh} />;

  const header = (
    <Header variant='h1' description={sublines[floci.state]} actions={refreshButton}>
      Console Home
    </Header>
  );

  return (
    <ContentLayout header={header}>
      <SpaceBetween size='l'>
        {isOlderFlociVersion(floci.version, BASE_FLOCI_VERSION) && (
          <Alert type='warning'>
            This console needs Floci {BASE_FLOCI_VERSION} or newer (you run {floci.version}).
            Upgrade Floci, or use the {OLDER_FLOCI_IMAGE_TAG} image ({OLDER_FLOCI_IMAGE}).
          </Alert>
        )}
        {isNewerFlociVersion(floci.version, TESTED_FLOCI_VERSION) && (
          <Alert type='info'>Not tested with Floci {floci.version} yet.</Alert>
        )}
        <Grid gridDefinition={TWO_COLUMNS}>
          <SpaceBetween size='l'>
            <RecentServices />
            <ConnectYourApp />
            <ConnectYourAgent />
          </SpaceBetween>
          <FlociCard />
        </Grid>
      </SpaceBetween>
    </ContentLayout>
  );
}
