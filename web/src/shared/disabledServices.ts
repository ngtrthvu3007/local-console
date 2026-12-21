import { FLOCI_SERVICE_RUNNING } from "@localconsole/core/shared";

/** A key Floci does not report is not counted as off. */
export const disabledServices = <TService extends { flociKeys: string[] }>(
  services: TService[],
  flociServices: Record<string, string>,
): TService[] =>
  services.filter((service) =>
    service.flociKeys.some(
      (key) => Object.hasOwn(flociServices, key) && flociServices[key] !== FLOCI_SERVICE_RUNNING,
    ),
  );
