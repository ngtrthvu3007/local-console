import { skipToken, useQueries, useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import {
  MAILBOX_REFRESH_INTERVAL_MS,
  needsMimeFields,
  withMimeFields,
  type Email,
} from "@localconsole/core/ses";
import { useSesService } from "./useSesService.ts";

const mailboxQueryKey = ["ses", "mailbox"];

export function useMailbox(autoRefresh = false) {
  const ses = useSesService();

  return useQuery({
    queryKey: mailboxQueryKey,
    queryFn: ses.listEmails,
    refetchInterval: autoRefresh ? MAILBOX_REFRESH_INTERVAL_MS : false,
  });
}

// Outside mailboxQueryKey so Auto refresh doesn't re-read the MIME (mail never changes)
export function useEmailContent(email?: Email) {
  const ses = useSesService();

  return useQuery({
    queryKey: ["ses", "email", email?.Id],
    // skipToken instead of enabled: TypeScript knows email is set when queryFn runs
    queryFn: email && !email.RejectReason ? () => ses.readEmail(email) : skipToken,
    staleTime: Infinity,
    gcTime: 0,
  });
}

// Not under mailboxQueryKey: Refresh, Auto refresh and deletes don't re-read the MIME
export function useMimeFields(emails: Email[] | undefined): Email[] | undefined {
  const ses = useSesService();
  const results = useQueries({
    queries: (emails ?? []).filter(needsMimeFields).map((email) => ({
      queryKey: ["ses", "mimeFields", email.Id],
      queryFn: async () => {
        const { subject, to } = await ses.readEmail(email);
        return { subject, to };
      },
      staleTime: Infinity,
    })),
  });

  const pending = (emails ?? []).filter(needsMimeFields);

  return emails?.map((email) => {
    const data = results[pending.indexOf(email)]?.data;
    return data ? withMimeFields(email, data) : email;
  });
}

export function useSendEmail() {
  const ses = useSesService();

  return useInvalidatingMutation(ses.sendEmail, mailboxQueryKey);
}

export function useDeleteEmails() {
  const ses = useSesService();

  return useInvalidatingMutation((ids: string[]) => ses.deleteEmails(ids), mailboxQueryKey);
}
