import HelpPanel from "@cloudscape-design/components/help-panel";
import Link from "@cloudscape-design/components/link";
import { ELASTICACHE_SERVICE_ID } from "@localconsole/core/elasticache";
import { SERVICE_DOCS_URL } from "@shared/constants.ts";
import { HelpAgentSection } from "@shared/components/HelpAgentSection.tsx";

export function ElastiCacheHelp() {
  return (
    <HelpPanel
      header={<h2>Amazon ElastiCache</h2>}
      footer={
        <Link href={`${SERVICE_DOCS_URL}/${ELASTICACHE_SERVICE_ID}`} external>
          Learn more
        </Link>
      }
    >
      <p>Valkey / Redis caches, and the keys your app writes to them.</p>
      <h3>Common tasks</h3>
      <ul>
        <li>
          Create a cluster, then copy the <b>Connection string</b> from <b>Details</b>.
        </li>
        <li>
          On <b>Keys</b>, choose <b>Run</b> to see what your app wrote.
        </li>
        <li>
          Select a key to change it or <b>Set TTL</b>.
        </li>
      </ul>
      <HelpAgentSection
        serviceId={ELASTICACHE_SERVICE_ID}
        tools={["elasticache_read_key", "elasticache_update_key"]}
      />
      <h3>Differs from AWS</h3>
      <ul>
        <li>Always Valkey 8: the engine you pick is only a label.</li>
        <li>Data is cleared when Floci restarts.</li>
      </ul>
    </HelpPanel>
  );
}
