import { useState } from "react";
import Alert from "@cloudscape-design/components/alert";
import Button from "@cloudscape-design/components/button";
import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  BASE_FLOCI_VERSION,
  TESTED_FLOCI_VERSION,
  isNewerFlociVersion,
  isOlderFlociVersion,
} from "@localconsole/core/shared";
import { services } from "../../registry.ts";
import { ResponsiveActions } from "@shared/components/ResponsiveActions.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useFlociStatus } from "@shared/hooks/useFlociStatus.ts";
import { useHelpPanel } from "@shared/hooks/useHelpPanel.ts";
import { CONSOLE_IMAGE, OLDER_FLOCI_IMAGE_TAG } from "@shared/constants.ts";
import { ChangeVersionModal } from "./ChangeVersionModal.tsx";
import { ConnectYourAgent } from "./ConnectYourAgent.tsx";
import { ConnectYourApp } from "./ConnectYourApp.tsx";
import { GetStarted } from "./GetStarted.tsx";
import { ContinueCard } from "./ContinueCard.tsx";
import { disabledServices } from "@shared/disabledServices.ts";
import { HomeHelp } from "./help.tsx";
import { ResetFlociModal } from "./ResetFlociModal.tsx";

const OLDER_FLOCI_IMAGE = `${CONSOLE_IMAGE}:${OLDER_FLOCI_IMAGE_TAG}`;
const serviceList = new Intl.ListFormat("en", { type: "conjunction" });

export function Home() {
  const floci = useFlociStatus();
  const config = useLoadedConfig();
  const [resetting, setResetting] = useState(false);
  const [changingVersion, setChangingVersion] = useState(false);
  useHelpPanel(HomeHelp);

  const turnedOff = disabledServices(services, floci.services);

  const sublines = {
    checking: "Checking Floci…",
    down: `Floci isn't responding at ${floci.endpoint} · checked ${floci.checkedAt}`,
    running: `Local Console ${config.version} · Floci ${floci.version ?? ""} at ${config.flociPublicUrl} · checked ${floci.checkedAt}`,
  };

  const actions = (
    <ResponsiveActions toolbar>
      <Button iconName='refresh' ariaLabel='Refresh' onClick={floci.refresh} />
      <Button onClick={() => setChangingVersion(true)}>Change version</Button>
      <Button disabled={floci.state !== "running"} onClick={() => setResetting(true)}>
        Reset data
      </Button>
    </ResponsiveActions>
  );

  const header = (
    <Header variant='h1' description={sublines[floci.state]} actions={actions}>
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
        {turnedOff.length > 0 && (
          <Alert type='warning'>
            Turned off in Floci: {serviceList.format(turnedOff.map((service) => service.name))}.
            Their pages won't load until you turn them on in Floci.
          </Alert>
        )}
        <GetStarted />
        <ContinueCard />
        <ConnectYourApp />
        <ConnectYourAgent />
      </SpaceBetween>
      <ChangeVersionModal
        visible={changingVersion}
        version={floci.version}
        onDismiss={() => setChangingVersion(false)}
      />
      <ResetFlociModal visible={resetting} onDismiss={() => setResetting(false)} />
    </ContentLayout>
  );
}
