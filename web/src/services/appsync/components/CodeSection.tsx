import { useEffect, useRef } from "react";
import type { Control, FieldValues, Path } from "react-hook-form";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { FormValueEditor } from "@shared/components/ValueEditor.tsx";
import {
  CODE_CHECK_NOTE,
  RUNTIME_LABELS,
  RUNTIMES,
  isUntouched,
  type ResolverCode,
} from "@localconsole/core/appsync";
import { SHORT_EDITOR_HEIGHT_PX } from "@shared/constants.ts";

const EDITOR_HEIGHT_PX = 320;

export const CODE_NAMES = { code: "code", request: "request", response: "response" } as const;
export const RUNTIME_ITEMS = Object.values(RUNTIMES).map((value) => ({
  value,
  label: RUNTIME_LABELS[value],
}));

interface Props<TValues extends FieldValues> {
  control: Control<TValues, unknown, FieldValues>;
  runtime: string;
  names: { code: Path<TValues>; request: Path<TValues>; response: Path<TValues> };
}

export function CodeSection<TValues extends FieldValues>({
  control,
  runtime,
  names,
}: Props<TValues>) {
  return (
    <Container
      header={
        <Header variant='h2' description={CODE_CHECK_NOTE}>
          Code
        </Header>
      }
    >
      {runtime === RUNTIMES.js ? (
        <FormValueEditor
          control={control}
          name={names.code}
          label='Resolver code'
          language='javascript'
          height={EDITOR_HEIGHT_PX}
        />
      ) : (
        <SpaceBetween size='l'>
          <FormValueEditor
            control={control}
            name={names.request}
            label='Request mapping template'
            language='velocity'
            height={SHORT_EDITOR_HEIGHT_PX}
          />
          <FormValueEditor
            control={control}
            name={names.response}
            label='Response mapping template'
            language='velocity'
            height={SHORT_EDITOR_HEIGHT_PX}
          />
        </SpaceBetween>
      )}
    </Container>
  );
}

// Swap in the new template only if the code is still the old template or empty, so user edits survive
export function useCodeTemplate(
  template: ResolverCode,
  read: () => ResolverCode,
  set: (name: keyof ResolverCode, value: string) => void,
) {
  const last = useRef(template);
  const handlers = useRef({ read, set });
  handlers.current = { read, set };

  useEffect(() => {
    if (last.current === template) return;
    if (isUntouched(handlers.current.read(), last.current)) {
      handlers.current.set("code", template.code ?? "");
      handlers.current.set("request", template.request ?? "");
      handlers.current.set("response", template.response ?? "");
    }
    last.current = template;
  }, [template]);
}
