import Link from "@cloudscape-design/components/link";
import { useFollow } from "@shared/hooks/useFollow.ts";
import { logsRoutes } from "@localconsole/core/logs";

// No existence check; the Logs page shows not found itself
export function LogGroupLink({ name }: { name: string }) {
  const follow = useFollow();
  return (
    <Link href={logsRoutes.group(name)} onFollow={follow}>
      {name}
    </Link>
  );
}

export function ViewInLogsLink({ href }: { href: string }) {
  const follow = useFollow();
  return (
    <Link href={href} onFollow={follow}>
      View in CloudWatch Logs
    </Link>
  );
}
