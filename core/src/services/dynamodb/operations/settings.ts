import {
  DescribeTimeToLiveCommand,
  UpdateTableCommand,
  UpdateTimeToLiveCommand,
  type DynamoDBClient,
  type StreamSpecification,
  type TimeToLiveDescription,
} from "@aws-sdk/client-dynamodb";
import {
  DEFAULT_STREAM_VIEW_TYPE,
  TTL_STATUS_ENABLED,
  type StreamViewTypeId,
} from "#services/dynamodb/constants.ts";

export interface TimeToLiveChange {
  enabled: boolean;
  attributeName: string;
}

export interface StreamChange {
  enabled: boolean;
  viewType: StreamViewTypeId;
  current?: StreamSpecification;
}

/** Disabling TTL still requires the current attribute name. */
export const toTimeToLiveChange = (
  partial: Partial<TimeToLiveChange>,
  current: TimeToLiveDescription,
): TimeToLiveChange => ({
  enabled: partial.enabled ?? current.TimeToLiveStatus === TTL_STATUS_ENABLED,
  attributeName: partial.attributeName || current.AttributeName || "",
});

export const toStreamChange = (
  partial: Partial<Omit<StreamChange, "current">>,
  current: StreamSpecification | undefined,
): StreamChange => ({
  enabled: partial.enabled ?? Boolean(current?.StreamEnabled),
  viewType: partial.viewType ?? current?.StreamViewType ?? DEFAULT_STREAM_VIEW_TYPE,
  current,
});

export const getTimeToLive = async (dynamodb: DynamoDBClient, table: string) =>
  (await dynamodb.send(new DescribeTimeToLiveCommand({ TableName: table })))
    .TimeToLiveDescription ?? {};

export const updateTimeToLive = (
  dynamodb: DynamoDBClient,
  table: string,
  { enabled, attributeName }: TimeToLiveChange,
) =>
  dynamodb.send(
    new UpdateTimeToLiveCommand({
      TableName: table,
      TimeToLiveSpecification: { Enabled: enabled, AttributeName: attributeName },
    }),
  );

const setStream = (dynamodb: DynamoDBClient, table: string, specification: StreamSpecification) =>
  dynamodb.send(new UpdateTableCommand({ TableName: table, StreamSpecification: specification }));

// DynamoDB can't change the stream view type while enabled: disable then re-enable (the stream ARN changes)
export async function updateStream(
  dynamodb: DynamoDBClient,
  table: string,
  { enabled, viewType, current }: StreamChange,
) {
  if (!enabled) return setStream(dynamodb, table, { StreamEnabled: false });
  if (current?.StreamEnabled) {
    if (current.StreamViewType === viewType) return undefined;
    await setStream(dynamodb, table, { StreamEnabled: false });
  }
  return setStream(dynamodb, table, { StreamEnabled: true, StreamViewType: viewType });
}
