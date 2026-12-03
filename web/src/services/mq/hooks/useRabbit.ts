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
import { RABBIT_API_PATH } from "../constants.ts";

// Mọi dữ liệu RabbitMQ của một broker nằm dưới key này: ghi xong thì làm mới cả nhóm
const rabbitQueryKey = (broker: string) => ["mq", "rabbit", broker];

const rabbitUrl = (broker: string, path: string) =>
  `${RABBIT_API_PATH}/${encodeURIComponent(broker)}/${path}`;

const segment = encodeURIComponent;

// User/pass đi kèm từng request; backend chuyển nguyên sang RabbitMQ, không lưu
function send<T>(url: string, authorization: string, method = "GET", body?: unknown) {
  return fetchJson<T>(url, {
    method,
    headers: { authorization, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const isUnauthorized = (error: unknown) =>
  (error as { code?: string } | null)?.code === RABBIT_ERROR_CODES.unauthorized;

// Sai user/pass: báo để quay lại form đăng nhập
export function useOnUnauthorized(error: unknown, onUnauthorized: () => void) {
  const unauthorized = isUnauthorized(error);

  useEffect(() => {
    if (unauthorized) onUnauthorized();
  }, [unauthorized, onUnauthorized]);
}

// Query key có cả user/pass: đăng nhập lại không đọc nhầm lỗi 401 cũ trong cache
// (chỉ nằm trong bộ nhớ, không lưu đi đâu)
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

// Xem trước cũng là thao tác ghi (message bị đánh dấu redelivered) nên chạy khi bấm, không cache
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
