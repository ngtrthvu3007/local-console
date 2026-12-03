import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { useTableExists } from "../hooks/useTables.ts";
import { dynamodbRoutes } from "@localconsole/core/dynamodb";

export function TableLink({ name }: { name: string }) {
  const exists = useTableExists(name).data;
  return <ReferenceLink name={name} href={dynamodbRoutes.table(name)} missing={exists === false} />;
}
