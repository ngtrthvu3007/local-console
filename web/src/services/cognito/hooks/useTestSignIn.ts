import { useMutation } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { COGNITO_QUERY_ROOT, useCognitoService } from "./useCognitoService.ts";

export function useSignIn() {
  const cognito = useCognitoService();

  return useMutation({ mutationFn: cognito.signIn });
}

export function useRespondNewPassword() {
  const cognito = useCognitoService();

  // The user just moved from FORCE_CHANGE_PASSWORD to CONFIRMED: refresh the open user list / detail
  return useInvalidatingMutation(cognito.respondNewPassword, [COGNITO_QUERY_ROOT]);
}
