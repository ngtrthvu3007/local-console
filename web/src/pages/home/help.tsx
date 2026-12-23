import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { showGetStartedAgain, useGetStarted } from "@shared/getStarted.ts";
import { useFlociStatus } from "@shared/hooks";
import { RESET_DATABASE_NOTE } from "@localconsole/core/rds";
import { isFlociNoteShown } from "@localconsole/core/shared";
import { FLOCI_VERSION_ENV, GETTING_STARTED_URL, UPGRADING_FLOCI_URL } from "@shared/constants.ts";

export function HomeHelp() {
  const { hidden } = useGetStarted();
  const { version } = useFlociStatus();
  const leftovers = isFlociNoteShown(RESET_DATABASE_NOTE, version)
    ? "cache, broker and database"
    : "DocumentDB and Amazon MQ";
  return (
    <HelpPanel
      header={<h2>Console Home</h2>}
      footer={
        <Link href={GETTING_STARTED_URL} external>
          Learn more
        </Link>
      }
    >
      <p>
        Check that Floci is running and grab the settings your app needs to reach it. Everything in
        the console lives in Floci, on your machine.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Check Floci's status and version under the page title. A warning lists the services turned
          off in Floci.
        </li>
        <li>
          Copy the environment from <b>Connect your app</b>: on host, in Docker, or for Terraform.
        </li>
        <li>
          Point your coding assistant at the MCP server with <b>Connect your AI agent</b>.
        </li>
        {hidden && (
          <li>
            Hid <b>Get started</b>? <Link onFollow={showGetStartedAgain}>Show it again</Link>.
          </li>
        )}
        <li>
          Jump back to a page from <b>Continue where you left off</b>.
        </li>
        <li>
          Press <b>/</b> to find a service or one of your resources by name, like a queue or a
          bucket.
        </li>
      </ul>
      <h3>Good to know</h3>
      <ul>
        <li>No sign-in and no IAM. Floci doesn't check permissions.</li>
        <li>The first search after you open the console can take a moment.</li>
        <li>
          The region chip only switches this browser. Your app and the MCP server keep{" "}
          <code>AWS_REGION</code>.
        </li>
        <li>
          <b>Reset data</b> wipes every service in every region. Run{" "}
          <code>docker compose restart floci</code> after it to stop leftover {leftovers}{" "}
          containers.
        </li>
      </ul>
      <h3>Upgrade or stay</h3>
      <ul>
        <li>
          The page header shows the version that runs now. The console picks up a new one after
          Floci restarts.
        </li>
        <li>
          To stay on a version, set <code>{FLOCI_VERSION_ENV}</code> in <code>.env</code>. Use{" "}
          <b>Change version</b> for the steps.
        </li>
        <li>Back up your data before changing versions.</li>
        <li>
          <Link href={UPGRADING_FLOCI_URL} external>
            Upgrading Floci
          </Link>
        </li>
      </ul>
    </HelpPanel>
  );
}
