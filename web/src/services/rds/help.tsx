import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { RDS_SERVICE_ID } from "@localconsole/core/rds";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function RdsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon RDS</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${RDS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Real PostgreSQL and MySQL databases for your app.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Choose <b>Create database</b> and pick PostgreSQL or MySQL.
        </li>
        <li>
          When it's <b>Available</b>, copy the <b>URL from your machine</b> on{" "}
          <b>Connectivity &amp; security</b>.
        </li>
        <li>
          For Lambda, use the <b>Endpoint</b> and <b>Port</b> on the same tab.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={RDS_SERVICE_ID}
        tools={["rds_read_database", "rds_create_database"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>The endpoint only works from Lambda and containers in the compose.</li>
        <li>A stopped database stays stopped.</li>
        <li>
          After <b>Reset data</b>, run <code>docker compose restart floci</code>.
        </li>
      </ul>
    </HelpPanel>
  );
}
