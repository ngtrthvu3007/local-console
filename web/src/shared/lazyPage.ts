import type { ComponentType } from "react";
import type { RouteObject } from "react-router";

// Loads a service's code and SDK only when its page opens, keeping the main bundle small
//   { path, ...lazyPage(() => import("./pages/BucketList.tsx"), "BucketList") }
export const lazyPage = <Name extends string>(
  load: () => Promise<Record<Name, ComponentType>>,
  name: Name,
): Pick<RouteObject, "lazy"> => ({
  lazy: async () => ({ Component: (await load())[name] }),
});
