import { useEffect, useRef } from "react";
import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import { FormMultiselect } from "@shared/components/form/FormFields.tsx";
import { withDefaultNetwork } from "@localconsole/core/ecs";
import { useNetworkOptions } from "../hooks/useNetworkOptions.ts";

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  names: { subnets: Path<TValues>; securityGroups: Path<TValues> };
}

// New form (both fields empty): preselect the default subnet / group once the lists load; an existing target keeps its values
export function NetworkFields<TValues extends FieldValues>({ control, names }: Props<TValues>) {
  const network = useNetworkOptions().data;
  const subnets = useController({ control, name: names.subnets }).field;
  const securityGroups = useController({ control, name: names.securityGroups }).field;
  const filled = useRef(false);

  useEffect(() => {
    if (!network || filled.current) return;
    filled.current = true;
    const current = { subnets: subnets.value ?? [], securityGroups: securityGroups.value ?? [] };
    const next = withDefaultNetwork(current, network.defaults);
    if (next === current) return;
    subnets.onChange(next.subnets);
    securityGroups.onChange(next.securityGroups);
  }, [network, subnets, securityGroups]);

  return (
    <>
      <FormMultiselect
        control={control}
        name={names.subnets}
        label='Subnets'
        description='Floci needs a subnet that exists; the default subnets are there from the start.'
        placeholder='Choose subnets'
        options={network?.subnets ?? []}
      />
      <FormMultiselect
        control={control}
        name={names.securityGroups}
        label='Security groups - optional'
        placeholder='Choose security groups'
        options={network?.securityGroups ?? []}
      />
    </>
  );
}
