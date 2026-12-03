import Link from "@cloudscape-design/components/link";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { useFollow } from "../hooks/useFollow.ts";

// Deleted resources get no link: the target page would only say "not found"
export function ReferenceLink({
  name,
  href,
  missing,
}: {
  name: string;
  href: string;
  missing: boolean;
}) {
  const follow = useFollow();
  if (missing) return <StatusIndicator type='warning'>{name} (not found)</StatusIndicator>;
  return (
    <Link href={href} onFollow={follow}>
      {name}
    </Link>
  );
}
