import Link from "@cloudscape-design/components/link";
import { useResourceIndex } from "../../services/cloudformation/hooks/useResourceIndex.ts";
import { useTerraformIndex } from "../../services/terraform/hooks/useTerraformIndex.ts";
import { cloudformationRoutes } from "@localconsole/core/cloudformation";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";
import { useFollow } from "../hooks/useFollow.ts";

const OVERWRITE_WARNING = "Changes made here are overwritten on the stack's next deploy.";
const TERRAFORM_OVERWRITE_WARNING = "Changes made here are overwritten on the next apply.";

interface Props {
  type: string;
  physicalId: string;
  separated?: boolean;
}

export function StackLink({ type, physicalId, separated }: Props) {
  const follow = useFollow();
  const stack = useResourceIndex().data?.(type, physicalId);
  const entries = useTerraformIndex().data?.(type, physicalId);
  const first = entries?.[0];
  if (!stack && !first) return null;
  const more = (entries?.length ?? 0) - 1;
  return (
    <span>
      {separated && DETAIL_SEPARATOR}
      {stack && (
        <>
          Stack:{" "}
          <Link href={cloudformationRoutes.stack(stack)} onFollow={follow}>
            {stack}
          </Link>
          . {OVERWRITE_WARNING}
        </>
      )}
      {first && (
        <>
          {stack && DETAIL_SEPARATOR}Managed by Terraform:{" "}
          <Link href={first.stateHref} onFollow={follow}>
            {first.stateKey}
          </Link>{" "}
          ({first.address}){more > 0 && ` and ${more} more`}. {TERRAFORM_OVERWRITE_WARNING}
        </>
      )}
    </span>
  );
}
