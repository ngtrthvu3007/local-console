import { useEffect } from "react";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";
import { APP_NAME } from "../constants.ts";
import { createStore } from "../store.ts";
import { DETAIL_SEPARATOR } from "@localconsole/core/shared";

const store = createStore<BreadcrumbGroupProps.Item[]>([]);

export const useBreadcrumbItems = store.use;

export const pageTitle = (crumbs: { text: string }[]) =>
  [...crumbs.map((crumb) => crumb.text).reverse(), APP_NAME].join(DETAIL_SEPARATOR);

export function useBreadcrumbs(items: BreadcrumbGroupProps.Item[]) {
  // Compare by content: items is a new array every render
  const signature = JSON.stringify(items);
  useEffect(() => {
    store.set(JSON.parse(signature));
    return () => store.set([]);
  }, [signature]);
}
