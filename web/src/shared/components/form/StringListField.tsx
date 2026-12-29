import AttributeEditor from "@cloudscape-design/components/attribute-editor";
import FormField from "@cloudscape-design/components/form-field";
import Input from "@cloudscape-design/components/input";
import type { FieldErrors } from "react-hook-form";

// From formState: a Controller's error type has no per-row entries
export type StringListErrors = FieldErrors<{ items: string[] }>["items"];

interface Props {
  items: string[];
  onChange: (items: string[]) => void;
  errors: StringListErrors;
  label: string;
  description: string;
  itemLabel: string;
  itemAriaLabel: string;
  placeholder: string;
  addText: string;
  empty: string;
  maxItems?: number;
}

export function StringListField({
  items,
  onChange,
  errors,
  label,
  description,
  itemLabel,
  itemAriaLabel,
  placeholder,
  addText,
  empty,
  maxItems = Infinity,
}: Props) {
  return (
    <FormField label={label} description={description} errorText={errors?.message} stretch>
      <AttributeEditor
        items={items}
        definition={[
          {
            label: itemLabel,
            control: (item, index) => (
              <Input
                ariaLabel={`${itemAriaLabel} ${index + 1}`}
                placeholder={placeholder}
                invalid={Boolean(errors?.[index])}
                value={item}
                onChange={({ detail }) =>
                  onChange(items.map((old, at) => (at === index ? detail.value : old)))
                }
              />
            ),
            errorText: (_item, index) => errors?.[index]?.message,
          },
        ]}
        addButtonText={addText}
        disableAddButton={items.length >= maxItems}
        removeButtonText='Remove'
        i18nStrings={{
          removeButtonAriaLabel: (item) => `Remove ${itemAriaLabel.toLowerCase()} ${item}`.trim(),
        }}
        empty={empty}
        onAddButtonClick={() => onChange([...items, ""])}
        onRemoveButtonClick={({ detail }) =>
          onChange(items.filter((_item, at) => at !== detail.itemIndex))
        }
      />
    </FormField>
  );
}
