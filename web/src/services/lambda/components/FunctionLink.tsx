import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { functionNameOfArn, lambdaRoutes, type FunctionTab } from "@localconsole/core/lambda";
import { useFunctionExists } from "../hooks/useFunctions.ts";

export function FunctionLink({ arn, tab }: { arn: string; tab?: FunctionTab }) {
  const name = functionNameOfArn(arn);
  const exists = useFunctionExists(name).data;
  return (
    <ReferenceLink name={name} href={lambdaRoutes.function(name, tab)} missing={exists === false} />
  );
}
