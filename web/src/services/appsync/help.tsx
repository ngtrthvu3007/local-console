import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { APPSYNC_SERVICE_ID } from "@localconsole/core/appsync";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function AppSyncHelp() {
  return (
    <HelpPanel
      header={<h2>AWS AppSync</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${APPSYNC_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Build GraphQL APIs and run queries the way your app does.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create API</b>, then edit it on the <b>Schema</b> tab.
        </li>
        <li>
          Add a data source, then <b>Attach resolver</b> to a field.
        </li>
        <li>
          Run a query on the <b>Queries</b> tab.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={APPSYNC_SERVICE_ID}
        tools={["appsync_run_query", "appsync_put_resolver"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>No subscriptions, caching or merged APIs.</li>
        <li>Resolver code is checked only when a query runs.</li>
      </ul>
    </HelpPanel>
  );
}
