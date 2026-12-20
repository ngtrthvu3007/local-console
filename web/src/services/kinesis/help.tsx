import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { KINESIS_SERVICE_ID } from "@localconsole/core/kinesis";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function KinesisHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon Kinesis Data Streams</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${KINESIS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Streams your app writes to. Put test records and read them shard by shard.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Choose <b>Create data stream</b>.
        </li>
        <li>
          Add your consumer on the <b>Lambda triggers</b> tab.
        </li>
        <li>
          <b>Put record</b>, then <b>Get records</b> on the <b>Data viewer</b> tab.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={KINESIS_SERVICE_ID}
        tools={["kinesis_put_record", "kinesis_read_record"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Deleting a stream keeps its Lambda triggers.</li>
        <li>Schedules never deliver to a stream.</li>
      </ul>
    </HelpPanel>
  );
}
