import { useEffect, useRef, useState, type ReactNode } from "react";
import { useController, type Control, type FieldValues, type Path } from "react-hook-form";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import Select from "@cloudscape-design/components/select";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { KEY_ARN_PREFIX, KEY_PENDING, kmsKeyIdSchema } from "@localconsole/core/kms";
import { useKeyOptions } from "../hooks/useKeys.ts";

const CUSTOM_VALUE = "custom";
// Generic label: Lambda accepts only ARNs, other services also key IDs / aliases; the schema error says which
const CUSTOM_OPTION = { value: CUSTOM_VALUE, label: "Enter a key manually" };
// Floci records the key but keeps using it when it is disabled / deleted
const FLOCI_NOTE =
  "Floci records the key but doesn't stop using it when the key is disabled or deleted.";

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  name: Path<TValues>;
  label: ReactNode;
  defaultLabel: string;
  description?: ReactNode;
}

export function FormKeySelect<TValues extends FieldValues>(props: Props<TValues>) {
  const { control, name, label, defaultLabel, description = FLOCI_NOTE } = props;
  const options = useKeyOptions();
  const [typing, setTyping] = useState(false);
  const { field, fieldState } = useController({ control, name });
  const choices = [{ value: "", label: defaultLabel }, ...(options.data ?? []), CUSTOM_OPTION];

  // Input hidden (switched to a non-KMS option) with a half-typed ARN: react-hook-form keeps the hidden
  // field's value, so the form can't submit and shows no error. Clear only invalid values: StrictMode runs
  // a fake cleanup on mount, and clearing a valid key would drop the Edit form's current key
  const latest = useRef(field);
  latest.current = field;
  useEffect(
    () => () => {
      if (!kmsKeyIdSchema.safeParse(latest.current.value).success) latest.current.onChange("");
    },
    [],
  );

  const value = String(field.value ?? "");
  const known = choices.find((choice) => choice.value === value && choice !== CUSTOM_OPTION);
  const custom = typing || !known;

  return (
    <FormField label={label} description={description} errorText={fieldState.error?.message}>
      <SpaceBetween size='xs'>
        <Select
          ref={field.ref}
          filteringType='auto'
          statusType={options.isLoading ? "loading" : "finished"}
          options={choices}
          selectedOption={custom ? CUSTOM_OPTION : (known ?? null)}
          onChange={({ detail }) => {
            const picked = detail.selectedOption.value ?? "";
            setTyping(picked === CUSTOM_VALUE);
            field.onChange(picked === CUSTOM_VALUE ? KEY_PENDING : picked);
          }}
          onBlur={field.onBlur}
        />
        {custom && (
          <Input
            value={value === KEY_PENDING ? "" : value}
            placeholder={`${KEY_ARN_PREFIX}…:key/…`}
            invalid={Boolean(fieldState.error)}
            onChange={({ detail }) => field.onChange(detail.value || KEY_PENDING)}
            onBlur={field.onBlur}
          />
        )}
      </SpaceBetween>
    </FormField>
  );
}
