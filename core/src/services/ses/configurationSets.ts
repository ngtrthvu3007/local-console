import {
  type EventDestination,
  type EventDestinationDefinition,
  type EventType,
} from "@aws-sdk/client-sesv2";
import { EVENT_TYPE_LABELS, type AddableEventType, type DestinationKind } from "./constants.ts";

export interface DestinationInput {
  kind: DestinationKind;
  arn: string;
  eventTypes: EventType[];
  enabled: boolean;
}

// Update overwrites the whole destination, so enabling / disabling must resend the rest
export function toDefinition(input: DestinationInput): EventDestinationDefinition {
  return {
    Enabled: input.enabled,
    MatchingEventTypes: input.eventTypes,
    ...(input.kind === "sns"
      ? { SnsDestination: { TopicArn: input.arn } }
      : { EventBridgeDestination: { EventBusArn: input.arn } }),
  };
}

// Destinations created outside the console may be another type (Kinesis…): undefined when unreadable
export function toInput(destination: EventDestination): DestinationInput | undefined {
  const topic = destination.SnsDestination?.TopicArn;
  const bus = destination.EventBridgeDestination?.EventBusArn;
  const target = topic
    ? { kind: "sns" as const, arn: topic }
    : bus
      ? { kind: "eventbus" as const, arn: bus }
      : undefined;
  return (
    target && {
      ...target,
      eventTypes: destination.MatchingEventTypes ?? [],
      enabled: Boolean(destination.Enabled),
    }
  );
}

export const eventTypeLabel = (type: EventType) =>
  EVENT_TYPE_LABELS[type as AddableEventType] ?? type.toLowerCase();
