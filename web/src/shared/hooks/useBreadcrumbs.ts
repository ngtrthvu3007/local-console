import { useEffect } from "react";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import { createStore } from "../store.ts";

const store = createStore<BreadcrumbGroupProps.Item[]>([]);

export const useBreadcrumbItems = store.use;

export function useBreadcrumbs(items: BreadcrumbGroupProps.Item[]) {
  // Compare by content: items is a new array every render
  const signature = JSON.stringify(items);
  useEffect(() => {
    store.set(JSON.parse(signature));
    return () => store.set([]);
  }, [signature]);
}
