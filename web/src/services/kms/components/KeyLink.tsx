import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useKeyExists } from "../hooks/useKeys.ts";
import { keyLabel, kmsRoutes } from "@localconsole/core/kms";

export function KeyLink({ value }: { value: string }) {
  const exists = useKeyExists(value).data;
  return (
    <ReferenceLink name={keyLabel(value)} href={kmsRoutes.key(value)} missing={exists === false} />
  );
}
