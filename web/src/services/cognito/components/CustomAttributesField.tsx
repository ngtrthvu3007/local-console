import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import { type FieldErrors } from "react-hook-form";
import {
  CUSTOM_ATTRIBUTE_PERMANENT_NOTE,
  CUSTOM_ATTRIBUTE_PREFIX,
  type CreatePoolForm,
} from "@localconsole/core/cognito";

type Values = Pick<CreatePoolForm, "customAttributes">;

const EXAMPLE_NAME = "role";

interface Props {
  names: string[];
  onChange: (names: string[]) => void;
  // From formState: a Controller's error type has no per-row entries
  errors: FieldErrors<Values>["customAttributes"];
  label: string;
}

export function CustomAttributesField({ names, onChange, errors, label }: Props) {
  return (
    <FormField
      label={label}
      description={`Enter a name without the ${CUSTOM_ATTRIBUTE_PREFIX} prefix: ${EXAMPLE_NAME} becomes ${CUSTOM_ATTRIBUTE_PREFIX}${EXAMPLE_NAME}. ${CUSTOM_ATTRIBUTE_PERMANENT_NOTE}`}
      errorText={errors?.message}
      stretch
    >
      <AttributeEditor
        items={names}
        definition={[
          {
            label: "Name",
            control: (name, index) => (
              <Input
                ariaLabel={`Custom attribute name ${index + 1}`}
                placeholder={EXAMPLE_NAME}
                invalid={Boolean(errors?.[index])}
                value={name}
                onChange={({ detail }) =>
                  onChange(names.map((old, at) => (at === index ? detail.value : old)))
                }
              />
            ),
            errorText: (_name, index) => errors?.[index]?.message,
          },
        ]}
        addButtonText='Add attribute'
        removeButtonText='Remove'
        i18nStrings={{
          removeButtonAriaLabel: (name) => `Remove custom attribute ${name}`.trim(),
        }}
        empty='No custom attributes.'
        onAddButtonClick={() => onChange([...names, ""])}
        onRemoveButtonClick={({ detail }) =>
          onChange(names.filter((_name, at) => at !== detail.itemIndex))
        }
      />
    </FormField>
  );
}
