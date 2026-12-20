import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { S3_SERVICE_ID } from "@localconsole/core/s3";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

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
      <p>Buckets and the files your app stores in them.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a bucket, then copy the code from the <b>Connect</b> card on <b>Properties</b>.
        </li>
        <li>
          Open <b>Objects</b> to preview or download what your app wrote.
        </li>
        <li>
          Add an <b>Event notifications</b> rule to send uploads to a function or queue.
        </li>
      </ul>
      <HelpAgentSection serviceId={S3_SERVICE_ID} tools={["s3_read_object", "s3_put_object"]} />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          Use path-style addressing: <code>forcePathStyle: true</code>.
        </li>
        <li>Lifecycle rules run about once a minute.</li>
        <li>
          A rule to a deleted target blocks notification changes. Use <b>Remove broken rules</b>.
        </li>
      </ul>
    </HelpPanel>
  );
}
