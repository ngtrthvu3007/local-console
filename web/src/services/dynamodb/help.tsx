import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { DYNAMODB_SERVICE_ID } from "@localconsole/core/dynamodb";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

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
      <p>
        Tables your app reads and writes. Add test data, check what a query returns, and run a
        function on every item change.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>Create a table with a name and a partition key.</li>
        <li>
          On the <b>Items</b> tab, use <b>Create item</b> or <b>Import</b> a JSON file to add test
          data.
        </li>
        <li>
          Choose <b>Query</b> and enter a partition key value to see what your app will read.
        </li>
        <li>
          Turn on the <b>Stream</b> on the <b>Settings</b> tab, then use <b>Add trigger</b> to run a
          Lambda function on every change.
        </li>
      </ul>
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          Floci deletes expired TTL items every 60 seconds. Until then you can still read them.
        </li>
        <li>
          Changing the stream's record data gives the stream a new ARN. Add its Lambda triggers
          again.
        </li>
        <li>The console only adds indexes when you create the table.</li>
      </ul>
    </HelpPanel>
  );
}
