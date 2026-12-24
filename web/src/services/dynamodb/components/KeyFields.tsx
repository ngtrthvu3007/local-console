import { Controller, type Control, type FieldValues, type Path } from "react-hook-form";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import { KEY_TYPES } from "@localconsole/core/dynamodb";

const KEY_TYPE_OPTIONS = Object.entries(KEY_TYPES).map(([value, label]) => ({
  value,
  label,
}));

// The type select is fixed to fit its longest option ("Number") without clipping; the key name flexes
const TYPE_SELECT_WIDTH_PX = 136;
const ROW_GAP_PX = 8;
const rowStyle = {
  display: "grid",
  gridTemplateColumns: `minmax(0, 1fr) ${TYPE_SELECT_WIDTH_PX}px`,
  gap: ROW_GAP_PX,
} as const;

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  // e.g. "partitionKey", "indexes.0.sortKey"
  path: string;
  label?: string;
  // Without a label (the index editor shows it as a column header), screen readers still need one
  ariaLabel?: string;
  optional?: boolean;
  description?: string;
  placeholder?: string;
}

export function KeyFields<TValues extends FieldValues>(props: Props<TValues>) {
  const { control, path, label, ariaLabel, optional, description, placeholder } = props;
  const fieldName = label ?? ariaLabel;
  const namePath = `${path}.name` as Path<TValues>;
  const typePath = `${path}.type` as Path<TValues>;
  return (
    <Controller
      control={control}
      name={namePath}
      render={({ field: nameField, fieldState: nameState }) => (
        <Controller
          control={control}
          name={typePath}
          render={({ field: typeField, fieldState: typeState }) => (
            <FormField
              label={label && optional ? `${label} - optional` : label}
              description={description}
              errorText={nameState.error?.message ?? typeState.error?.message}
            >
              <div style={rowStyle}>
                <Input
                  value={nameField.value ?? ""}
                  placeholder={placeholder}
                  invalid={Boolean(nameState.error)}
                  ariaLabel={`${fieldName} name`}
                  onChange={({ detail }) => nameField.onChange(detail.value)}
                />
                <Select
                  options={KEY_TYPE_OPTIONS}
                  ariaLabel={`${fieldName} type`}
                  invalid={Boolean(typeState.error)}
                  selectedOption={
                    KEY_TYPE_OPTIONS.find((option) => option.value === typeField.value) ?? null
                  }
                  onChange={({ detail }) => typeField.onChange(detail.selectedOption.value)}
                />
              </div>
            </FormField>
          )}
        />
      )}
    />
  );
}
