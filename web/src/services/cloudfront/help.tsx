import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { CLOUDFRONT_SERVICE_ID } from "@localconsole/core/cloudfront";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function CloudFrontHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon CloudFront</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${CLOUDFRONT_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Distributions in front of a bucket or your local API, at a local URL.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          <b>Create distribution</b> and pick the bucket with your built site.
        </li>
        <li>
          Open the <b>Local URL</b> to see your site.
        </li>
        <li>
          Route <code>/api/*</code> with an origin on <b>Origins</b> and a behavior on{" "}
          <b>Behaviors</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={CLOUDFRONT_SERVICE_ID}
        tools={["cloudfront_create_distribution", "cloudfront_put_behavior"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Nothing is cached, and invalidations finish at once.</li>
        <li>The local URL needs public DNS, so it doesn't work offline.</li>
        <li>No CloudFront Functions or Lambda@Edge.</li>
      </ul>
    </HelpPanel>
  );
}
