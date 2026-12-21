import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { SMS_REFRESH_INTERVAL_MS, type PublishSmsInput } from "@localconsole/core/sns";
import { SNS_QUERY_ROOT } from "./useTopics.ts";
import { useSnsService } from "./useSnsService.ts";

const smsQueryKey = [SNS_QUERY_ROOT, "sms"];

export function useSmsInbox(autoRefresh: boolean) {
  const sns = useSnsService();

  return useQuery({
    queryKey: smsQueryKey,
    queryFn: sns.listSms,
    refetchInterval: autoRefresh ? SMS_REFRESH_INTERVAL_MS : false,
  });
}

export function useClearSms() {
  const sns = useSnsService();

  return useInvalidatingMutation(sns.clearSms, smsQueryKey);
}

export function usePublishSms() {
  const sns = useSnsService();

  return useInvalidatingMutation((input: PublishSmsInput) => sns.publishSms(input), smsQueryKey);
}
