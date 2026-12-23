import type { Control, FieldValues, Path } from "react-hook-form";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormInput, FormMultiselect } from "@shared/components/form/FormFields.tsx";
import { textOptions } from "@shared/selectOptions.ts";

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  eventTypes: readonly string[];
}

const field = <TValues extends FieldValues>(name: "events" | "prefix" | "suffix") =>
  name as Path<TValues>;

export function EventFilterFields<TValues extends FieldValues>({
  control,
  eventTypes,
}: Props<TValues>) {
  return (
    <SpaceBetween size='m'>
      <FormMultiselect
        control={control}
        name={field<TValues>("events")}
        label='Event types'
        options={textOptions(eventTypes)}
      />
      <ColumnLayout columns={2}>
        <FormInput
          control={control}
          name={field<TValues>("prefix")}
          label='Prefix - optional'
          placeholder='uploads/'
        />
        <FormInput
          control={control}
          name={field<TValues>("suffix")}
          label='Suffix - optional'
          placeholder='.png'
        />
      </ColumnLayout>
    </SpaceBetween>
  );
}
