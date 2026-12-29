import { IdentityType, VerificationStatus } from "@aws-sdk/client-sesv2";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import { useSesService } from "./useSesService.ts";

const identitiesQueryKey = ["ses", "identities"];

export function useIdentities() {
  const ses = useSesService();

  return useQuery({ queryKey: identitiesQueryKey, queryFn: ses.listIdentities });
}

export function useVerifiedSenders(): string[] {
  const identities = useIdentities();

  return (identities.data ?? [])
    .filter(
      (identity) =>
        identity.IdentityType === IdentityType.EMAIL_ADDRESS &&
        identity.VerificationStatus === VerificationStatus.SUCCESS,
    )
    .flatMap(({ IdentityName }) => IdentityName ?? []);
}

export function useCreateEmailIdentity() {
  const ses = useSesService();

  return useInvalidatingMutation((email: string) => ses.createIdentity(email), identitiesQueryKey);
}

export function useDeleteIdentities() {
  const ses = useSesService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (names: string[]) => ses.deleteIdentities(names),
    // exact: don't refetch GetEmailIdentity of the deleted identity (404)
    onSuccess: () => queryClient.invalidateQueries({ queryKey: identitiesQueryKey, exact: true }),
  });
}

const identityKey = (name: string) => [...identitiesQueryKey, name];

export function useIdentityConfigurationSets() {
  const ses = useSesService();
  const identities = useIdentities();
  const names = (identities.data ?? []).flatMap((identity) => identity.IdentityName ?? []);

  const results = useQueries({
    queries: names.map((name) => ({
      queryKey: identityKey(name),
      queryFn: () => ses.getIdentityConfigurationSet(name),
      retry: false,
    })),
  });

  return new Map<string, string | undefined>(
    names.map((name, index) => [name, results[index].data]),
  );
}

export function useSetIdentityConfigurationSet() {
  const ses = useSesService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ses.setIdentityConfigurationSet,
    onSuccess: (_result, { identity }) =>
      queryClient.invalidateQueries({ queryKey: identityKey(identity) }),
  });
}
