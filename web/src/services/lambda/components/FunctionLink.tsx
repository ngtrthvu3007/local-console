import { ReferenceLink } from "@shared/components/MissingReference.tsx";
import { functionNameOfArn, lambdaRoutes, type FunctionTab } from "@localconsole/core/lambda";
import { useFunctionExists } from "../hooks/useFunctions.ts";

export function FunctionNameLink({ name, tab }: { name: string; tab?: FunctionTab }) {
  const exists = useFunctionExists(name).data;
  return (
    <ReferenceLink name={name} href={lambdaRoutes.function(name, tab)} missing={exists === false} />
  );
}

export function FunctionLink({ arn, tab }: { arn: string; tab?: FunctionTab }) {
  return <FunctionNameLink name={functionNameOfArn(arn)} tab={tab} />;
}
