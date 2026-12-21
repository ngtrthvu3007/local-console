import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { DOCDB_SERVICE_ID } from "@localconsole/core/docdb";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function DocDbHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon DocumentDB</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${DOCDB_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>MongoDB-compatible clusters that run as real MongoDB containers.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Choose <b>Create cluster</b> and write down the password.
        </li>
        <li>
          Copy the connection string on the <b>Connectivity</b> tab.
        </li>
        <li>From your machine, run the forward command, then connect Compass or mongosh.</li>
      </ul>
      <HelpAgentSection
        serviceId={DOCDB_SERVICE_ID}
        tools={["docdb_read_cluster", "docdb_create_cluster"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          Always MongoDB 7.0, without TLS: remove <code>tls=true</code>.
        </li>
        <li>No stop, start or reboot.</li>
      </ul>
    </HelpPanel>
  );
}
