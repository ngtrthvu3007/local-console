import { useEffect } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchJson, runEach } from "@localconsole/core/shared";
import {
  RABBIT_ERROR_CODES,
  type CreateQueueInput,
  type Exchange,
  type PeekedMessage,
  type PublishInput,
  type PublishResult,
  type Queue,
} from "@server/routes/rabbitmq/contract.ts";
import { QUEUE_REFRESH_INTERVAL_MS } from "@localconsole/core/mq";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { regionHeader } from "@shared/hooks/useRegion.ts";
import { ROUTES } from "@server/constants.ts";

const rabbitQueryKey = (broker: string) => ["mq", "rabbit", broker];

export const rabbitUrl = (broker: string, path: string) =>
  `${ROUTES.rabbitmq}/${encodeURIComponent(broker)}/${path}`;

const segment = encodeURIComponent;

// Credentials go with each request; the backend forwards them to RabbitMQ without storing them
function send<T>(url: string, authorization: string, method = "GET", body?: unknown) {
  return fetchJson<T>(url, {
    method,
    headers: { authorization, "Content-Type": "application/json", ...regionHeader() },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const isUnauthorized = (error: unknown) =>
  (error as { code?: string } | null)?.code === RABBIT_ERROR_CODES.unauthorized;

export function useOnUnauthorized(error: unknown, onUnauthorized: () => void) {
  const unauthorized = isUnauthorized(error);

  useEffect(() => {
    if (unauthorized) onUnauthorized();
  }, [unauthorized, onUnauthorized]);
}

// Credentials are part of the query key so signing in again doesn't read a stale cached 401
// (memory only, never persisted)
export function useQueues(broker: string, authorization: string, autoRefresh: boolean) {
  return useQuery({
    queryKey: [...rabbitQueryKey(broker), authorization, "queues"],
    queryFn: () => send<Queue[]>(rabbitUrl(broker, "queues"), authorization),
    refetchInterval: autoRefresh ? QUEUE_REFRESH_INTERVAL_MS : false,
    retry: false,
  });
}

export function useExchanges(broker: string, authorization: string) {
  return useQuery({
    queryKey: [...rabbitQueryKey(broker), authorization, "exchanges"],
    queryFn: () => send<Exchange[]>(rabbitUrl(broker, "exchanges"), authorization),
    retry: false,
  });
}

export const useCreateQueue = (broker: string, authorization: string) =>
  useInvalidatingMutation(
    ({ name, ...input }: CreateQueueInput & { name: string }) =>
      send(rabbitUrl(broker, `queues/${segment(name)}`), authorization, "PUT", input),
    rabbitQueryKey(broker),
  );

export const useDeleteQueues = (broker: string, authorization: string) =>
  useInvalidatingMutation(
    (names: string[]) =>
      runEach(names, String, (name) =>
        send(rabbitUrl(broker, `queues/${segment(name)}`), authorization, "DELETE"),
      ),
    rabbitQueryKey(broker),
  );

export const usePurgeQueue = (broker: string, authorization: string) =>
  useInvalidatingMutation(
    (name: string) =>
      send(rabbitUrl(broker, `queues/${segment(name)}/messages`), authorization, "DELETE"),
    rabbitQueryKey(broker),
  );

export const usePublish = (broker: string, authorization: string) =>
  useInvalidatingMutation(
    ({ exchange, ...input }: PublishInput & { exchange: string }) =>
      send<PublishResult>(
        rabbitUrl(broker, `exchanges/${segment(exchange)}/publish`),
        authorization,
        "POST",
        input,
      ),
    rabbitQueryKey(broker),
  );

// Peek is a write (messages get marked redelivered): run on click, no cache
export const usePeek = (broker: string, authorization: string) =>
  useMutation({
    mutationFn: ({ queue, count }: { queue: string; count: number }) =>
      send<PeekedMessage[]>(
        rabbitUrl(broker, `queues/${segment(queue)}/peek`),
        authorization,
        "POST",
        { count },
      ),
  });
