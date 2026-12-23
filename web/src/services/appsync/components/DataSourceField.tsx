import { useWatch, type Control, type FieldValues, type Path } from "react-hook-form";
import type { DataSource } from "@aws-sdk/client-appsync";
import { FormSelect } from "@shared/components/form/FormFields.tsx";
import {
  DATA_SOURCE_TYPES,
  LAMBDA_INVOKE_NOTE,
  dataSourceOptions,
} from "@localconsole/core/appsync";

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  name: Path<TValues>;
  dataSources: DataSource[];
}

export function DataSourceField<TValues extends FieldValues>({
  control,
  name,
  dataSources,
}: Props<TValues>) {
  const selected = useWatch({ control, name });
  const type = dataSources.find((dataSource) => dataSource.name === selected)?.type;

  return (
    <FormSelect
      control={control}
      name={name}
      label='Data source'
      placeholder='Choose a data source'
      description={type === DATA_SOURCE_TYPES.lambda ? LAMBDA_INVOKE_NOTE : undefined}
      options={dataSourceOptions(dataSources)}
    />
  );
}
