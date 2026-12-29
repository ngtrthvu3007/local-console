import { StringListField, type StringListErrors } from "@shared/components/form";
import {
  CUSTOM_ATTRIBUTE_PERMANENT_NOTE,
  CUSTOM_ATTRIBUTE_PREFIX,
} from "@localconsole/core/cognito";

const EXAMPLE_NAME = "role";

interface Props {
  names: string[];
  onChange: (names: string[]) => void;
  errors: StringListErrors;
  label: string;
}

export function CustomAttributesField({ names, onChange, errors, label }: Props) {
  return (
    <StringListField
      items={names}
      onChange={onChange}
      errors={errors}
      label={label}
      description={`Enter a name without the ${CUSTOM_ATTRIBUTE_PREFIX} prefix: ${EXAMPLE_NAME} becomes ${CUSTOM_ATTRIBUTE_PREFIX}${EXAMPLE_NAME}. ${CUSTOM_ATTRIBUTE_PERMANENT_NOTE}`}
      itemLabel='Name'
      itemAriaLabel='Custom attribute name'
      placeholder={EXAMPLE_NAME}
      addText='Add attribute'
      empty='No custom attributes.'
    />
  );
}
