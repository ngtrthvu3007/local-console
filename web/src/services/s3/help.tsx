import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { S3_SERVICE_ID } from "@localconsole/core/s3";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function S3Help() {
  return (
    <HelpPanel
      header={<h2>Amazon S3</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${S3_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>
        Buckets and the files your app stores in them. Check what got written, fix a file by hand,
        and send uploads to a function, queue or topic.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a bucket, then copy the code from the <b>Connect</b> card on the <b>Properties</b>{" "}
          tab.
        </li>
        <li>
          Run your app and open the <b>Objects</b> tab. Click an object to preview or download it.
        </li>
        <li>
          Add an <b>Event notifications</b> rule for <code>s3:ObjectCreated:*</code> to process
          uploads with a function or queue.
        </li>
      </ul>
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          Use path-style addressing: bucket subdomains don't reach Floci from other containers. Set{" "}
          <code>forcePathStyle: true</code> (Node.js) or <code>addressing_style: "path"</code>{" "}
          (Python).
        </li>
        <li>
          Lifecycle rules run about once a minute. Day counts round up to the next midnight UTC.
        </li>
        <li>
          A rule that points at a deleted function, queue or topic blocks every notification change.
          Use <b>Remove broken rules</b>.
        </li>
      </ul>
    </HelpPanel>
  );
}
