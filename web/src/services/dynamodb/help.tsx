import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { DYNAMODB_SERVICE_ID } from "@localconsole/core/dynamodb";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function DynamoDbHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon DynamoDB</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${DYNAMODB_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Tables your app reads and writes.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          On <b>Items</b>, choose <b>Create item</b> or <b>Import</b> a JSON file.
        </li>
        <li>
          <b>Query</b> a partition key to see what your app reads.
        </li>
        <li>
          Turn on the <b>Stream</b> on <b>Settings</b>, then <b>Add trigger</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={DYNAMODB_SERVICE_ID}
        tools={["dynamodb_read_item", "dynamodb_put_item"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Expired TTL items stay readable for up to 60 seconds.</li>
        <li>Changing the stream's record data gives it a new ARN. Add its triggers again.</li>
      </ul>
    </HelpPanel>
  );
}
