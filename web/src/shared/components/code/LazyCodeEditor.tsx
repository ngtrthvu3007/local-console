import { lazy, Suspense, type ComponentProps } from "react";
import Spinner from "@cloudscape-design/components/spinner";

const CodeEditor = lazy(() => import("./CodeEditor.tsx"));

export function LazyCodeEditor(props: ComponentProps<typeof CodeEditor>) {
  return (
    <Suspense fallback={<Spinner />}>
      <CodeEditor {...props} />
    </Suspense>
  );
}
