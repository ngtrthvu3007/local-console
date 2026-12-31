import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { HelpAgentSection } from "@shared/components";
import { S3VECTORS_SERVICE_ID, SIMILAR_COUNT } from "@localconsole/core/s3vectors";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";

export function S3VectorsHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon S3 Vectors</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${S3VECTORS_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>
        Vectors your app stores to search by meaning. A vector bucket holds indexes, and every
        vector in an index has the same dimension.
      </p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Choose <b>Create vector bucket</b>, then <b>Create index</b> with the dimension of your
          embedding model.
        </li>
        <li>
          Copy the code on the <b>Connect your app</b> tab to write vectors.
        </li>
        <li>
          On the <b>Vectors</b> tab, choose a key to read its metadata, or select a vector and
          choose <b>Find similar</b> or <b>Delete</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={S3VECTORS_SERVICE_ID}
        tools={["s3vectors_read_bucket", "s3vectors_read_index"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>
          AWS returns at most {SIMILAR_COUNT.max} results per search. Floci has no limit, so check
          larger numbers on AWS.
        </li>
        <li>
          Floci keeps vectors in memory: about 220 MB in total with 5,000 vectors of 1,024
          dimensions, and 730 MB with 20,000.
        </li>
      </ul>
    </HelpPanel>
  );
}
