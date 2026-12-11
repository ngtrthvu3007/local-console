import { DELETE_FAILED_STATUS, STUB_REASON_MARKER } from "./constants.ts";

interface EventWithReason {
  LogicalResourceId?: string;
  ResourceStatusReason?: string;
}

export const isStubReason = (reason = "") => reason.includes(STUB_REASON_MARKER);

export function latestReasons(events: readonly EventWithReason[]): Map<string, string> {
  const reasons = new Map<string, string>();

  for (const { LogicalResourceId, ResourceStatusReason } of events) {
    if (LogicalResourceId && ResourceStatusReason && !reasons.has(LogicalResourceId)) {
      reasons.set(LogicalResourceId, ResourceStatusReason);
    }
  }

  return reasons;
}

export const stubbedResources = <T extends { LogicalResourceId?: string }>(
  resources: readonly T[],
  reasons: ReadonlyMap<string, string>,
) =>
  resources.filter(({ LogicalResourceId }) => isStubReason(reasons.get(LogicalResourceId ?? "")));

export function deleteFailures<T extends { LogicalResourceId?: string; ResourceStatus?: string }>(
  resources: readonly T[],
  events: readonly EventWithReason[],
) {
  const reasons = latestReasons(events);

  return resources
    .filter((resource) => resource.ResourceStatus === DELETE_FAILED_STATUS)
    .map((resource) => ({ ...resource, reason: reasons.get(resource.LogicalResourceId ?? "") }));
}
