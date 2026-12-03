import Link from "@cloudscape-design/components/link";
import { useResourceIndex } from "../services/cloudformation/hooks/useResourceIndex.ts";
import { cloudformationRoutes } from "@localconsole/core/cloudformation";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { useFollow } from "./hooks/useFollow.ts";

interface Props {
  type: string;
  physicalId: string;
  separated?: boolean;
}

export function StackLink({ type, physicalId, separated }: Props) {
  const follow = useFollow();
  const stack = useResourceIndex().data?.(type, physicalId);
  if (!stack) return null;
  return (
    <span>
      {separated && DETAIL_SEPARATOR}Stack:{" "}
      <Link href={cloudformationRoutes.stack(stack)} onFollow={follow}>
        {stack}
      </Link>
    </span>
  );
}
