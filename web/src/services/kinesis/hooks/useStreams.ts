import { useMutation, useQuery } from "@tanstack/react-query";
import type { NewStream, StreamRow } from "@localconsole/core/kinesis";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useKinesisService } from "./useKinesisService.ts";

export type { StreamRow };

const KINESIS_QUERY_ROOT = "kinesis";
const streamsQueryKey = [KINESIS_QUERY_ROOT, "streams"];
const WITH_TRIGGERS = "with-triggers";
const streamQueryKey = (name: string, part?: string) =>
  part ? [KINESIS_QUERY_ROOT, "stream", name, part] : [KINESIS_QUERY_ROOT, "stream", name];

export function useStreams() {
  const kinesis = useKinesisService();

  return useQuery({ queryKey: streamsQueryKey, queryFn: kinesis.listStreams });
}

export function useStream(name: string) {
  const kinesis = useKinesisService();

  return useQuery({
    queryKey: streamQueryKey(name),
    queryFn: () => kinesis.getStream(name),
    retry: false,
  });
}

export function useShards(name: string) {
  const kinesis = useKinesisService();

  return useQuery({
    queryKey: streamQueryKey(name, "shards"),
    queryFn: () => kinesis.listShards(name),
  });
}

export function useCreateStream() {
  const kinesis = useKinesisService();

  return useInvalidatingMutation(
    (stream: NewStream) => kinesis.createStream(stream),
    [KINESIS_QUERY_ROOT],
  );
}

// No invalidation: the Data viewer only reloads when the user clicks Get records
export function usePutRecord(stream: string) {
  const kinesis = useKinesisService();

  return useMutation({
    mutationFn: (record: { partitionKey: string; data: string }) =>
      kinesis.putRecord(stream, record),
  });
}

export function useStreamsWithTriggers(streams: readonly Pick<StreamRow, "name" | "arn">[]) {
  const kinesis = useKinesisService();

  return useQuery({
    queryKey: [KINESIS_QUERY_ROOT, WITH_TRIGGERS, streams.map((stream) => stream.arn).join()],
    queryFn: () => kinesis.listStreamsWithTriggers(streams),
  });
}

export function useDeleteStreams() {
  const kinesis = useKinesisService();

  // Don't refetch the details: the deleted stream turns "not found" and unmounts the modal before it navigates back
  return useInvalidatingMutation(
    (names: readonly string[]) => kinesis.deleteStreams(names),
    streamsQueryKey,
    [KINESIS_QUERY_ROOT, WITH_TRIGGERS],
  );
}
