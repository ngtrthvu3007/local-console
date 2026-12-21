import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { LOGS_SERVICE_ID } from "@localconsole/core/logs";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function LogsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon CloudWatch Logs</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${LOGS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Read and search the logs your functions, containers and apps write.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Filter log groups by prefix, such as <code>/aws/lambda/</code>.
        </li>
        <li>
          On <b>Search</b>, type a filter pattern such as <code>ERROR</code>.
        </li>
        <li>
          Turn on <b>Auto refresh</b> while you reproduce the problem.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={LOGS_SERVICE_ID}
        tools={["logs_read_event", "logs_read_log_group"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Logs only: no metrics or alarms.</li>
        <li>At most 20,000 log events per account.</li>
      </ul>
    </HelpPanel>
  );
}
