import Link from "@cloudscape-design/components/link";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { localUrl } from "@localconsole/core/cloudfront";

export function LocalUrlLink({ id }: { id: string }) {
  const url = localUrl(useLoadedConfig().flociPublicUrl, id);
  return (
    <Link href={url} external>
      {url}
    </Link>
  );
}
