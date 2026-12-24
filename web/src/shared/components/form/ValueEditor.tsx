import { useState, type ReactNode } from "react";
import type { Control, FieldValues, Path } from "react-hook-form";
import type { EditorLanguage } from "../code/CodeEditor.tsx";
import { ControlledField } from "./FormFields.tsx";
import { LazyCodeEditor } from "../code/LazyCodeEditor.tsx";

const EDITOR_HEIGHT_PX = 360;

function editorLanguageOf(value: string): EditorLanguage {
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? "json" : "text";
  } catch {
    return "text";
  }
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  height?: number;
  language?: EditorLanguage;
  autoFocus?: boolean;
}

// Shows the raw value, no JSON formatting: saving formatted text would change what the backend wrote
export function ValueEditor({
  value,
  onChange,
  height = EDITOR_HEIGHT_PX,
  language,
  autoFocus,
}: Props) {
  // Pick the mode once from the initial value so typing doesn't keep switching it
  const [guessed] = useState(() => editorLanguageOf(value));

  return (
    <LazyCodeEditor
      value={value}
      onChange={onChange}
      language={language ?? guessed}
      height={height}
      autoFocus={autoFocus}
    />
  );
}

interface FieldProps<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  name: Path<TValues>;
  label: string;
  height?: number;
  language?: EditorLanguage;
  description?: ReactNode;
  autoFocus?: boolean;
}

export function FormValueEditor<TValues extends FieldValues>(props: FieldProps<TValues>) {
  const { height, language, autoFocus, ...fieldProps } = props;

  return (
    <ControlledField {...fieldProps} stretch>
      {(field) => (
        <ValueEditor
          value={field.value ?? ""}
          onChange={field.onChange}
          height={height}
          language={language}
          autoFocus={autoFocus}
        />
      )}
    </ControlledField>
  );
}
